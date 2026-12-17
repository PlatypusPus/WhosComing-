"""Tests for the order planner. The checked results come from docs/SPEC.md section 6.2."""

import itertools
import math
import random
import time
from fractions import Fraction

import pytest

from app import order
from app.models import Dish, Person
from app.order import plan_order

NEED = {"small": 3, "normal": 4, "large": 6}
CAN_EAT = {"nonveg": {"nonveg", "veg", "jain"}, "veg": {"veg", "jain"}, "jain": {"jain"}}


def dish(id, price, quarters, diet="veg"):
    return Dish(id=id, name=id, price_rupees=price, portions_quarters=quarters, diet=diet)


def person(id, diet="nonveg", liked=(), avoided=(), hunger="normal"):
    return Person(
        id=id, name=id.title(), diet=diet, hunger=hunger, liked=list(liked), avoided=list(avoided)
    )


MENU = [
    dish("biryani", 180, 4, "veg"),
    dish("paneer", 220, 6, "veg"),
    dish("chicken", 240, 6, "nonveg"),
    dish("dal", 120, 4, "jain"),
]
GUESTS = (
    [person(f"n{i}", "nonveg", ["chicken"]) for i in range(4)]
    + [person(f"v{i}", "veg", ["paneer"]) for i in range(3)]
    + [person("j0", "jain", ["dal"])]
)


def counts(plan):
    return {line.dish_id: line.count for line in plan.lines}


def check_rules(plan, menu, guests, budget, tax=5, fee=0):
    """Check an ok plan against every rule, using only the plan and the inputs."""
    assert plan.status == "ok", plan.reason
    dishes = {d.id: d for d in menu}
    eaten = dict.fromkeys(dishes, 0)
    shares = []
    assert [s.person_id for s in plan.shares] == [g.id for g in guests]
    for share, guest in zip(plan.shares, guests):
        assert sum(p.quarters for p in share.portions) == NEED[guest.hunger]
        assert share.total_quarters == NEED[guest.hunger]
        for portion in share.portions:
            assert portion.quarters > 0
            assert dishes[portion.dish_id].diet in CAN_EAT[guest.diet]
            assert portion.dish_id not in guest.avoided
            eaten[portion.dish_id] += portion.quarters
        usable = {d.id for d in menu if d.diet in CAN_EAT[guest.diet]} - set(guest.avoided)
        if usable & set(guest.liked):
            liked = sum(p.quarters for p in share.portions if p.dish_id in guest.liked)
            assert share.liked_share == pytest.approx(liked / NEED[guest.hunger])
            shares.append(share.liked_share)
        else:
            assert share.liked_share is None
    assert plan.lowest_liked_share == min(shares, default=None)

    ordered = counts(plan)
    assert all(1 <= count <= 20 for count in ordered.values())
    left = {
        id: d.portions_quarters * ordered.get(id, 0) - eaten[id] for id, d in dishes.items()
    }
    assert min(left.values()) >= 0
    assert {p.dish_id: p.quarters for p in plan.leftovers} == {k: v for k, v in left.items() if v}
    assert plan.leftover_quarters == sum(left.values())

    for line in plan.lines:
        assert line.cost_paise == dishes[line.dish_id].price_rupees * 100 * line.count
    assert plan.subtotal_paise == sum(line.cost_paise for line in plan.lines)
    assert abs(plan.tax_paise - Fraction(plan.subtotal_paise) * Fraction(str(tax)) / 100) <= 0.5
    assert plan.fee_paise == fee * 100
    assert plan.total_paise == plan.subtotal_paise + plan.tax_paise + plan.fee_paise
    assert plan.total_paise <= budget * 100


# The checked results in the specification


@pytest.mark.parametrize(
    "budget, expected, total, leftover, lowest",
    [
        (1700, {"chicken": 3, "paneer": 2, "dal": 1}, 134400, 2, 1.0),
        (1500, {"chicken": 3, "paneer": 2, "dal": 1}, 134400, 2, 1.0),
        (1200, {"chicken": 1, "paneer": 3, "dal": 2}, 119700, 0, 0.25),
    ],
)
def test_checked_budgets(budget, expected, total, leftover, lowest):
    plan = plan_order(MENU, GUESTS, budget, 5, 0)
    check_rules(plan, MENU, GUESTS, budget)
    assert counts(plan) == expected
    assert plan.total_paise == total
    assert plan.leftover_quarters == leftover
    assert plan.lowest_liked_share == lowest


def test_checked_over_budget():
    plan = plan_order(MENU, GUESTS, 1000, 5, 0)
    assert plan.status == "over_budget"
    assert plan.minimum_paise == 100800
    assert "1008 rupees" in plan.reason
    assert plan.lines == [] and plan.shares == []


# Other statuses


def test_nobody():
    assert plan_order(MENU, [], 1000, 5, 0).status == "nobody"
    assert plan_order([], [], 1000, 5, 0).status == "nobody"


def test_no_dish_names_the_person():
    plan = plan_order(MENU[:3], GUESTS, 5000, 5, 0)
    assert plan.status == "no_dish"
    assert plan.people_without_dish == ["j0"]
    assert "J0" in plan.reason


def test_empty_menu():
    plan = plan_order([], GUESTS, 5000, 5, 0)
    assert plan.status == "no_dish"
    assert plan.people_without_dish == [g.id for g in GUESTS]


def test_avoiding_every_dish_means_no_dish():
    guest = person("a", avoided=[d.id for d in MENU])
    assert plan_order(MENU, [guest], 5000, 5, 0).people_without_dish == ["a"]


def test_twenty_of_each_dish_is_not_enough():
    plan = plan_order([dish("tiny", 10, 1)], [person(f"p{i}") for i in range(6)], 5000, 5, 0)
    assert plan.status == "no_dish"
    assert plan.people_without_dish == []
    assert "20 of each dish" in plan.reason


def test_exactly_twenty_is_allowed():
    guests = [person(f"p{i}") for i in range(5)]
    plan = plan_order([dish("tiny", 10, 1)], guests, 5000, 5, 0)
    check_rules(plan, [dish("tiny", 10, 1)], guests, 5000)
    assert counts(plan) == {"tiny": 20}


# Money


def test_fee_and_tax_count_towards_the_budget():
    menu, guests = [dish("a", 100, 4)], [person("p")]
    check_rules(plan_order(menu, guests, 155, 5, 50), menu, guests, 155, fee=50)
    plan = plan_order(menu, guests, 154, 5, 50)
    assert plan.status == "over_budget"
    assert plan.minimum_paise == 15500


def test_fee_alone_over_budget():
    plan = plan_order([dish("a", 100, 4)], [person("p")], 20, 5, 50)
    assert plan.status == "over_budget"
    assert plan.minimum_paise == 15500


def test_one_paisa_over_budget_is_refused():
    # Tax on 100 rupees at 5.005% is 500.5 paise, which rounds up to 501.
    menu, guests = [dish("a", 100, 4)], [person("p")]
    plan = plan_order(menu, guests, 105, 5.005, 0)
    assert plan.status == "over_budget"
    assert plan.minimum_paise == 10501
    assert "105.01 rupees" in plan.reason


def test_free_food_and_no_budget():
    menu, guests = [dish("a", 0, 4)], [person("p")]
    check_rules(plan_order(menu, guests, 0, 5, 0), menu, guests, 0)


# Likes and avoided dishes


def test_avoided_dish_is_never_given_even_if_liked():
    guest = person("a", liked=["chicken", "dal"], avoided=["chicken"])
    plan = plan_order(MENU, [guest], 5000, 5, 0)
    check_rules(plan, MENU, [guest], 5000)
    assert counts(plan) == {"dal": 1}


def test_guest_with_no_usable_liked_dish_still_eats():
    guests = [person("v", "veg", ["chicken"]), person("n", "nonveg", ["chicken"])]
    plan = plan_order(MENU, guests, 5000, 5, 0)
    check_rules(plan, MENU, guests, 5000)
    assert plan.shares[0].liked_share is None
    assert plan.lowest_liked_share == 1.0  # the first guest does not drag this down


def test_nobody_has_a_liked_dish():
    guests = [person("a"), person("b")]
    plan = plan_order(MENU, guests, 5000, 5, 0)
    check_rules(plan, MENU, guests, 5000)
    assert plan.lowest_liked_share is None
    assert plan.leftover_quarters == 0


def test_dish_ids_no_longer_on_the_menu_are_ignored():
    guest = person("a", liked=["gone"], avoided=["also-gone"])
    plan = plan_order(MENU, [guest], 5000, 5, 0)
    check_rules(plan, MENU, [guest], 5000)
    assert plan.lowest_liked_share is None


def test_reason_does_not_promise_liked_food_when_someone_gets_none():
    menu = [dish("cheap", 10, 4), dish("dear", 500, 4)]
    guests = [person("a", liked=["cheap"]), person("b", liked=["dear"])]
    plan = plan_order(menu, guests, 100, 5, 0)
    check_rules(plan, menu, guests, 100)
    assert plan.lowest_liked_share == 0
    assert plan.reason.startswith("No plan within this budget gives everyone")


# Random cases with a fixed seed


def random_case(rng, people, dishes, max_portion=10):
    menu = [
        dish(f"d{i}", rng.randint(0, 300), rng.randint(1, max_portion), rng.choice(list(CAN_EAT)))
        for i in range(dishes)
    ]
    ids = [d.id for d in menu]
    guests = [
        person(
            f"p{i}",
            rng.choice(list(CAN_EAT)),
            rng.sample(ids, rng.randint(0, min(3, dishes))),
            rng.sample(ids, rng.randint(0, 1)),
            rng.choice(list(NEED)),
        )
        for i in range(people)
    ]
    return menu, guests


def test_rules_hold_on_random_cases():
    rng = random.Random(62)
    seen = {"ok": 0, "over_budget": 0, "no_dish": 0}
    for _ in range(150):
        menu, guests = random_case(rng, rng.randint(1, 10), rng.randint(2, 8))
        budget, tax, fee = rng.randint(50, 2500), rng.choice([0, 5, 12.5, 18]), rng.randint(0, 60)
        plan = plan_order(menu, guests, budget, tax, fee, time_limit=60)
        seen[plan.status] += 1
        if plan.status == "ok":
            check_rules(plan, menu, guests, budget, tax, fee)
        elif plan.status == "over_budget":
            assert plan.minimum_paise > budget * 100
    assert min(seen.values()) >= 10, seen  # every outcome was really tried


def best_by_brute_force(menu, guests, budget):
    """Try every way to share food. Returns (score, None) or (None, lowest cost in rupees).

    No tax or fee here, so costs are whole rupees. Ordering more than is eaten never helps,
    so each dish is ordered just often enough.
    """
    options = []  # for each guest: every legal split of their need over the menu
    for guest in guests:
        limits = [
            NEED[guest.hunger] if d.diet in CAN_EAT[guest.diet] and d.id not in guest.avoided else 0
            for d in menu
        ]
        splits = itertools.product(*(range(limit + 1) for limit in limits))
        liked = [i for i, d in enumerate(menu) if limits[i] and d.id in guest.liked]
        options.append(
            [
                (split, sum(split[i] for i in liked) if liked else None)
                for split in splits
                if sum(split) == NEED[guest.hunger]
            ]
        )
    best, cheapest = None, math.inf
    for choice in itertools.product(*options):
        eaten = [sum(column) for column in zip(*(split for split, _ in choice))]
        order_counts = [math.ceil(e / d.portions_quarters) for e, d in zip(eaten, menu)]
        cost = sum(c * d.price_rupees for c, d in zip(order_counts, menu))
        cheapest = min(cheapest, cost)
        if cost > budget:
            continue
        liked = [(q, NEED[g.hunger]) for (_, q), g in zip(choice, guests) if q is not None]
        lowest = min((Fraction(q, need) for q, need in liked), default=Fraction(0))
        left = sum(c * d.portions_quarters for c, d in zip(order_counts, menu)) - sum(eaten)
        score = (lowest, sum(q for q, _ in liked), -left, -cost)
        best = score if best is None else max(best, score)
    return best, cheapest


def test_matches_brute_force_on_small_cases():
    rng = random.Random(26)
    planned = 0
    for _ in range(60):
        menu, guests = random_case(rng, rng.randint(1, 3), 3, max_portion=7)
        budget = rng.randint(100, 900)
        plan = plan_order(menu, guests, budget, 0, 0, time_limit=60)
        if plan.status == "no_dish":
            continue
        best, cheapest = best_by_brute_force(menu, guests, budget)
        if best is None:
            assert plan.status == "over_budget"
            assert plan.minimum_paise == cheapest * 100
            continue
        planned += 1
        liked_total = sum(
            round(s.liked_share * s.total_quarters)
            for s in plan.shares
            if s.liked_share is not None
        )
        assert float(best[0]) == pytest.approx(plan.lowest_liked_share or 0)
        assert best[1:] == (liked_total, -plan.leftover_quarters, -plan.total_paise // 100)
    assert planned >= 20


def test_same_input_gives_the_same_plan():
    menu, guests = random_case(random.Random(5), 12, 8)
    first = plan_order(menu, guests, 3000, 5, 0, time_limit=60)
    check_rules(first, menu, guests, 3000)
    assert all(plan_order(menu, guests, 3000, 5, 0, time_limit=60) == first for _ in range(3))


def test_prints_nothing(capfd):
    plan_order(MENU, GUESTS, 1500, 5, 0)
    out, err = capfd.readouterr()
    assert out == "" and err == ""


# Running out of time, and not trusting the solver


def test_no_time_at_all():
    plan = plan_order(MENU, GUESTS, 1500, 5, 0, time_limit=0)
    assert plan.status == "timeout"
    assert plan.lines == []


def stop_after(monkeypatch, steps):
    """Pretend that time runs out after this many solver steps."""
    real, done = order._OrderModel._solve, itertools.count()
    monkeypatch.setattr(
        order._OrderModel,
        "_solve",
        lambda self, *args: real(self, *args) if next(done) < steps else (None, False),
    )


@pytest.mark.parametrize("steps", [1, 2])
def test_time_runs_out_before_the_fairness_steps_end(monkeypatch, steps):
    stop_after(monkeypatch, steps)
    plan = plan_order(MENU, GUESTS, 1500, 5, 0)
    check_rules(plan, MENU, GUESTS, 1500)
    assert "may not be the fairest" in plan.reason


@pytest.mark.parametrize("steps", [3, 4])
def test_time_runs_out_after_the_fairness_steps(monkeypatch, steps):
    stop_after(monkeypatch, steps)
    plan = plan_order(MENU, GUESTS, 1500, 5, 0)
    check_rules(plan, MENU, GUESTS, 1500)
    assert plan.lowest_liked_share == 1.0
    assert "may not have the lowest leftovers" in plan.reason


def test_wrong_solver_answer_is_never_returned(monkeypatch):
    nothing = order.Draft(counts=[0] * len(MENU), given=[{} for _ in GUESTS])
    monkeypatch.setattr(order._OrderModel, "_solve", lambda self, *args: (nothing, True))
    plan = plan_order(MENU, GUESTS, 1500, 5, 0)
    assert plan.status == "timeout"
    assert plan.lines == []


# The largest event allowed


def test_largest_event():
    """40 people and 40 dishes. Whether or not time runs out, the plan must be valid.

    The time check is loose on purpose: it catches a limit that is ignored, not a slow machine.
    """
    rng = random.Random(40)
    menu, guests = random_case(rng, 40, 40)
    started = time.monotonic()
    plan = plan_order(menu, guests, 6000, 5, 40, time_limit=5)
    assert time.monotonic() - started < 20
    check_rules(plan, menu, guests, 6000, 5, 40)
