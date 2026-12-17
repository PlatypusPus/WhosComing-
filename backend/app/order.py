"""Plans one fair group order. Owner: Agent B. See docs/SPEC.md section 6.2.

How it works, in short:

1. Describe the order to an optimisation solver (HiGHS): how many of each dish to
   order, and how many quarters of each dish each guest gets.
2. Solve it five times. Each time ask a new question, and keep the answers to the
   earlier questions fixed.
3. Turn the solver's answer into whole numbers and check every rule again in plain
   Python. Only a plan that passes is returned.

Food is counted in whole quarters and money in whole paise, so nothing depends on
decimal rounding inside the solver.
"""

import time
from bisect import bisect_right
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

import highspy

from .models import Dish, OrderLine, OrderPlan, Person, Portion, Share

QUARTERS_NEEDED = {"small": 3, "normal": 4, "large": 6}
DISHES_FOR_DIET = {
    "nonveg": {"nonveg", "veg", "jain"},
    "veg": {"veg", "jain"},
    "jain": {"jain"},
}
MAX_PER_DISH = 20

# A liked share is a number of quarters divided by 3, 4 or 6. All of those divide 12,
# so every possible share is a whole number of twelfths. Fairness is measured in
# twelfths to keep it an exact whole number.
TWELFTHS = 12


@dataclass(frozen=True)
class Guest:
    """One guest, with dishes given as positions in the menu."""

    person: Person
    need: int
    usable: frozenset[int]
    liked: frozenset[int]  # liked dishes they can also eat


@dataclass(frozen=True)
class Draft:
    """A solver answer in whole numbers, not yet checked."""

    counts: list[int]  # number ordered, one entry per dish
    given: list[dict[int, int]]  # for each guest: dish position to quarters


def plan_order(
    menu: Sequence[Dish],
    guests: Sequence[Person],  # only the people who are in
    budget_rupees: int,
    tax_percent: float,
    fee_rupees: int,
    time_limit: float = 5.0,  # seconds for all steps together
) -> OrderPlan:
    deadline = time.monotonic() + time_limit
    if not guests:
        return OrderPlan(status="nobody", reason="Nobody is in yet, so there is nothing to order.")

    table = [_read_guest(person, menu) for person in guests]
    hungry = [guest.person for guest in table if not guest.usable]
    if hungry:
        names = ", ".join(person.name for person in hungry)
        return OrderPlan(
            status="no_dish",
            reason=f"The menu has no suitable dish for {names}.",
            people_without_dish=[person.id for person in hungry],
        )

    def total_paise(subtotal_rupees: int) -> int:
        subtotal = subtotal_rupees * 100
        return subtotal + _tax_paise(subtotal, tax_percent) + fee_rupees * 100

    # The total only grows with the food cost, so "total within budget" is the same as
    # "food cost at most this many rupees". It is -1 if the fee alone is over budget.
    # Using the same rounding here and on the bill means rounding cannot break the budget.
    food_limit = bisect_right(range(budget_rupees + 1), budget_rupees * 100, key=total_paise) - 1

    model = _OrderModel(menu, table, deadline)

    # Step 1: the lowest possible cost.
    draft, finished = model.minimise(model.cost)
    if draft is None and finished:
        return OrderPlan(
            status="no_dish",
            reason=f"Everyone has a dish they can eat, but {MAX_PER_DISH} of each dish is not "
            "enough food for this group.",
        )
    if draft is not None and _food_cost(menu, draft) > food_limit:
        if finished and _follows_rules(menu, table, draft):
            minimum = total_paise(_food_cost(menu, draft))
            return OrderPlan(
                status="over_budget",
                reason=f"The cheapest order that feeds everyone costs {_rupees(minimum)} rupees, "
                f"which is over the budget of {budget_rupees} rupees.",
                minimum_paise=minimum,
            )
        draft = None

    # From here on, `best` is the latest plan that passed every check.
    best = None

    def keep(new: Draft | None) -> bool:
        nonlocal best
        if new is None or _food_cost(menu, new) > food_limit:
            return False
        if not _follows_rules(menu, table, new):
            return False
        best = new
        return True

    going = keep(draft) and finished
    fairness_done = False
    if going:
        model.limit_cost(food_limit)

        if any(guest.liked for guest in table):
            # Step 2: raise the lowest liked share as far as it will go.
            draft, finished = model.maximise(model.lowest_twelfths)
            going = keep(draft) and finished
            if going:
                model.fix_lowest_share(_lowest_twelfths(table, best))
                # Step 3: the most liked food in total.
                draft, finished = model.maximise(model.liked_total)
                going = keep(draft) and finished
            if going:
                model.fix_liked_total(sum(_liked_quarters(table, best)))
        fairness_done = going

        if going:
            # Step 4: the fewest leftovers. Everyone eats a fixed amount, so this is the
            # same as ordering the fewest quarters.
            draft, finished = model.minimise(model.ordered_quarters)
            going = keep(draft) and finished
        if going:
            model.fix_ordered_quarters(_ordered_quarters(menu, best))
            # Step 5: the lowest cost among the plans still left.
            draft, finished = model.minimise(model.cost)
            going = keep(draft) and finished

    if best is None:
        return OrderPlan(
            status="timeout",
            reason="No checked plan was ready in time. Please try again, or shorten the menu.",
        )
    return _write_plan(menu, table, best, tax_percent, fee_rupees, going, fairness_done)


def _read_guest(person: Person, menu: Sequence[Dish]) -> Guest:
    usable = frozenset(
        position
        for position, dish in enumerate(menu)
        if dish.diet in DISHES_FOR_DIET[person.diet] and dish.id not in person.avoided
    )
    liked = frozenset(position for position in usable if menu[position].id in person.liked)
    return Guest(person, QUARTERS_NEEDED[person.hunger], usable, liked)


def _tax_paise(subtotal_paise: int, tax_percent: float) -> int:
    """Tax on the food only, rounded to the nearest paisa, with halves rounded up."""
    exact = Decimal(subtotal_paise) * Decimal(str(tax_percent)) / 100
    return int(exact.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def _rupees(paise: int) -> str:
    return str(paise // 100) if paise % 100 == 0 else f"{paise // 100}.{paise % 100:02d}"


# The solver model


class _OrderModel:
    """The order written as unknowns and straight-line rules.

    The number of each dish ordered must be whole, and so must each guest's liked
    quarters. Once those are fixed, handing out food is a flow of whole quarters from
    dishes to guests, and such a flow always has a whole-number best answer. So the
    solver need not search over every single portion, which is faster.
    `_solve` makes sure the portions really are whole before they are used.
    """

    def __init__(self, menu: Sequence[Dish], table: Sequence[Guest], deadline: float):
        self.deadline = deadline
        self.solver = solver = highspy.Highs()
        solver.silent()
        solver.setOptionValue("threads", 1)  # same answer every time, and Lambda is small
        solver.setOptionValue("mip_rel_gap", 0.0)  # accept only the true best answer
        solver.setOptionValue("mip_abs_gap", 0.5)  # every goal is a whole number

        self.counts = [solver.addIntegral(0, MAX_PER_DISH) for _ in menu]
        self.given = [
            {dish: solver.addVariable(0, guest.need) for dish in sorted(guest.usable)}
            for guest in table
        ]
        self.lowest_twelfths = solver.addIntegral(0, TWELFTHS)

        # Everyone gets exactly their need.
        for guest, portions in zip(table, self.given):
            solver.addConstr(solver.qsum(portions.values()) == guest.need)
        # No dish is shared beyond what was ordered.
        for position, dish in enumerate(menu):
            eaten = [portions[position] for portions in self.given if position in portions]
            if eaten:
                ordered = dish.portions_quarters * self.counts[position]
                solver.addConstr(solver.qsum(eaten) <= ordered)
        # Quarters of liked food, only for guests with a liked dish they can eat.
        self.liked = []
        for guest, portions in zip(table, self.given):
            if guest.liked:
                liked = solver.addIntegral(0, guest.need)
                self.liked.append((guest, liked))
                solver.addConstr(solver.qsum(portions[dish] for dish in guest.liked) == liked)
                # liked / need >= lowest twelfths / 12, written without division.
                solver.addConstr(TWELFTHS * liked >= guest.need * self.lowest_twelfths)

        self.cost = solver.qsum(
            dish.price_rupees * count for dish, count in zip(menu, self.counts)
        )
        self.ordered_quarters = solver.qsum(
            dish.portions_quarters * count for dish, count in zip(menu, self.counts)
        )
        self.liked_total = solver.qsum(liked for _, liked in self.liked)

    def limit_cost(self, rupees: int) -> None:
        self.solver.addConstr(self.cost <= rupees)

    def fix_lowest_share(self, twelfths: int) -> None:
        for guest, liked in self.liked:
            # Round up: 7 twelfths of 4 quarters means at least 3 whole quarters.
            self.solver.addConstr(liked >= -(-twelfths * guest.need // TWELFTHS))

    def fix_liked_total(self, quarters: int) -> None:
        self.solver.addConstr(self.liked_total >= quarters)

    def fix_ordered_quarters(self, quarters: int) -> None:
        self.solver.addConstr(self.ordered_quarters <= quarters)

    def minimise(self, goal) -> tuple[Draft | None, bool]:
        return self._solve(self.solver.minimize, goal)

    def maximise(self, goal) -> tuple[Draft | None, bool]:
        return self._solve(self.solver.maximize, goal)

    def _solve(self, run, goal) -> tuple[Draft | None, bool]:
        """Return the best answer found, and whether the solver finished.

        (None, True) means the solver proved that no answer exists.
        """
        status, values = self._run(run, goal)
        if values is None:
            return None, status == highspy.HighsModelStatus.kInfeasible
        counts = [round(values[count.index]) for count in self.counts]
        if not self._portions_are_whole(values):
            values = self._share_out(run, goal, counts)
            if values is None:
                return None, False
        given = [
            {dish: round(values[part.index]) for dish, part in portions.items()}
            for portions in self.given
        ]
        return Draft(counts, given), status == highspy.HighsModelStatus.kOptimal

    def _run(self, run, goal):
        """One solver run. The values are None if it has no answer to give."""
        seconds_left = self.deadline - time.monotonic()
        if seconds_left <= 0:
            return highspy.HighsModelStatus.kTimeLimit, None
        self.solver.setOptionValue("time_limit", seconds_left)
        run(goal)
        found = self.solver.getInfo().primal_solution_status
        if found != highspy.SolutionStatus.kSolutionStatusFeasible:
            return self.solver.getModelStatus(), None
        return self.solver.getModelStatus(), list(self.solver.getSolution().col_value)

    def _portions_are_whole(self, values: list[float]) -> bool:
        parts = [values[part.index] for portions in self.given for part in portions.values()]
        return all(abs(part - round(part)) < 1e-4 for part in parts)

    def _share_out(self, run, goal, counts: list[int]) -> list[float] | None:
        """Ask again with the order fixed and every portion forced to be whole.

        This is quick, because only the sharing is left to decide.
        """
        parts = [part.index for portions in self.given for part in portions.values()]
        for variable, count in zip(self.counts, counts):
            self.solver.changeColBounds(variable.index, count, count)
        for part in parts:
            self.solver.changeColIntegrality(part, highspy.HighsVarType.kInteger)
        _, values = self._run(run, goal)
        for variable in self.counts:
            self.solver.changeColBounds(variable.index, 0, MAX_PER_DISH)
        for part in parts:
            self.solver.changeColIntegrality(part, highspy.HighsVarType.kContinuous)
        return values


# Plain Python sums and checks on a finished draft


def _food_cost(menu: Sequence[Dish], draft: Draft) -> int:
    return sum(dish.price_rupees * count for dish, count in zip(menu, draft.counts))


def _ordered_quarters(menu: Sequence[Dish], draft: Draft) -> int:
    return sum(dish.portions_quarters * count for dish, count in zip(menu, draft.counts))


def _liked_quarters(table: Sequence[Guest], draft: Draft) -> list[int]:
    return [
        sum(portions.get(dish, 0) for dish in guest.liked)
        for guest, portions in zip(table, draft.given)
    ]


def _lowest_twelfths(table: Sequence[Guest], draft: Draft) -> int:
    """The lowest liked share in twelfths, among guests with a liked dish they can eat."""
    return min(
        TWELFTHS * liked // guest.need
        for guest, liked in zip(table, _liked_quarters(table, draft))
        if guest.liked
    )


def _eaten(draft: Draft, dish: int) -> int:
    return sum(portions.get(dish, 0) for portions in draft.given)


def _follows_rules(menu: Sequence[Dish], table: Sequence[Guest], draft: Draft) -> bool:
    """Check every "always true" rule again, without trusting the solver."""
    if not all(0 <= count <= MAX_PER_DISH for count in draft.counts):
        return False
    for guest, portions in zip(table, draft.given, strict=True):
        if any(quarters < 0 for quarters in portions.values()):
            return False
        if sum(portions.values()) != guest.need:
            return False
        for position, quarters in portions.items():
            dish = menu[position]
            allowed = dish.diet in DISHES_FOR_DIET[guest.person.diet]
            if quarters and (not allowed or dish.id in guest.person.avoided):
                return False
    return all(
        _eaten(draft, position) <= dish.portions_quarters * draft.counts[position]
        for position, dish in enumerate(menu)
    )


# The answer


def _write_plan(
    menu: Sequence[Dish],
    table: Sequence[Guest],
    draft: Draft,
    tax_percent: float,
    fee_rupees: int,
    finished: bool,
    fairness_done: bool,
) -> OrderPlan:
    shares = [
        Share(
            person_id=guest.person.id,
            name=guest.person.name,
            portions=[
                Portion(dish_id=menu[dish].id, quarters=quarters)
                for dish, quarters in portions.items()
                if quarters
            ],
            total_quarters=sum(portions.values()),
            liked_share=liked / guest.need if guest.liked else None,
        )
        for guest, portions, liked in zip(table, draft.given, _liked_quarters(table, draft))
    ]
    left = [
        dish.portions_quarters * count - _eaten(draft, position)
        for position, (dish, count) in enumerate(zip(menu, draft.counts))
    ]
    subtotal = _food_cost(menu, draft) * 100
    tax = _tax_paise(subtotal, tax_percent)
    fee = fee_rupees * 100
    lowest = min((s.liked_share for s in shares if s.liked_share is not None), default=None)
    return OrderPlan(
        status="ok",
        reason=_explain(lowest, finished, fairness_done),
        lines=[
            OrderLine(
                dish_id=dish.id,
                name=dish.name,
                count=count,
                cost_paise=dish.price_rupees * count * 100,
            )
            for dish, count in zip(menu, draft.counts)
            if count
        ],
        shares=shares,
        leftovers=[
            Portion(dish_id=dish.id, quarters=quarters)
            for dish, quarters in zip(menu, left)
            if quarters
        ],
        leftover_quarters=sum(left),
        subtotal_paise=subtotal,
        tax_paise=tax,
        fee_paise=fee,
        total_paise=subtotal + tax + fee,
        lowest_liked_share=lowest,
    )


def _explain(lowest: float | None, finished: bool, fairness_done: bool) -> str:
    """One sentence that is true of this exact plan."""
    if not fairness_done:
        return (
            "This plan feeds everyone within the budget, but time ran out, "
            "so it may not be the fairest one."
        )
    if not finished:
        return (
            "This plan shares the liked food as well as the budget allows, but time ran out, "
            "so it may not have the lowest leftovers or cost."
        )
    if lowest is None:
        return "Nobody has a liked dish they can eat, so this plan has the fewest leftovers."
    if lowest == 1:
        return "Everyone with a liked dish they can eat gets only food they like."
    if lowest == 0:
        return (
            "No plan within this budget gives everyone some food they like, "
            "so this one gives the most liked food overall."
        )
    return (
        f"Everyone with a liked dish they can eat gets at least {int(lowest * 100)}% of their "
        "food from dishes they like, the best this budget allows."
    )
