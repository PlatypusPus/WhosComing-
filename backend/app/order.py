"""Plans one fair group order. Owner: Agent B. See docs/SPEC.md section 6.2."""

from collections.abc import Sequence

from .models import Dish, OrderPlan, Person


def plan_order(
    menu: Sequence[Dish],
    guests: Sequence[Person],  # only the people who are in
    budget_rupees: int,
    tax_percent: float,
    fee_rupees: int,
    time_limit: float = 5.0,  # seconds for all steps together
) -> OrderPlan:
    raise NotImplementedError
