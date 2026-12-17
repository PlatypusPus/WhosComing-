"""The sample event. The last test uses the real resolver and planner once they are merged."""

from datetime import datetime
from itertools import combinations

import pytest
from test_api import Party, client, simple_resolve, stand_ins  # noqa: F401  (two are fixtures)
from test_store import table  # noqa: F401  (a fixture)

from app import main, order, resolver
from app.demo import ANSWERS, UNLOCK, next_sunday, sample_event
from app.notes import CAN_EAT

IN_BEFORE = {"Meera", "Arjun", "Fatima"}
JOIN_LATER = {"Rohan", "Priya", "Dev", "Sana", "Imran", "Jignesh", "Nisha"}
NEVER_IN = {"Kabir", "Tara"}


def open_demo(client):  # noqa: F811
    response = client.post("/demo")
    assert response.status_code == 201
    made = response.json()
    assert set(made) == {"event_id", "organiser_token", "unlock_person_id"}
    party = Party.__new__(Party)
    party.client, party.url = client, f"/events/{made['event_id']}"
    party.token = made["organiser_token"]
    return party, made["unlock_person_id"]


def who_is_in(event):
    return {person["name"] for person in event["people"] if person["status"] == "in"}


def check_chain(client):  # noqa: F811
    party, unlock_id = open_demo(client)
    before = party.get()
    assert who_is_in(before) == IN_BEFORE
    assert before["headcount"] == 3
    rohan = party.join(person_id=unlock_id).json()
    after = party.answer(rohan).json()
    assert who_is_in(after) == IN_BEFORE | JOIN_LATER
    assert after["headcount"] == 10
    return party


def test_sample_event_is_clearly_a_sample(client):  # noqa: F811
    party, unlock_id = open_demo(client)
    event = party.get()
    assert event["is_sample"] is True
    assert event["title"].startswith("Sample event")
    assert len(event["people"]) == 12
    [unclaimed] = [p for p in event["people"] if not p["claimed"]]
    assert (unclaimed["id"], unclaimed["answer"]) == (unlock_id, "none")
    assert all(p["answer"] != "none" for p in event["people"] if p["claimed"])
    assert {p["name"] for p in event["people"]} == IN_BEFORE | JOIN_LATER | NEVER_IN


def test_every_sample_event_is_new(client):  # noqa: F811
    (first, _), (second, _) = open_demo(client), open_demo(client)
    assert first.url != second.url and first.token != second.token


def test_one_yes_starts_the_chain(client):  # noqa: F811
    check_chain(client)


def test_the_chain_has_several_steps():
    """Let people in one step at a time. A step may need a pair to join together."""
    group, steps = IN_BEFORE | {UNLOCK}, []
    while True:
        waiting = [n for n, a in ANSWERS.items() if a["answer"] == "if" and n not in group]
        singles = [{n} for n in waiting if can_join({n}, group)]
        pairs = [set(pair) for pair in combinations(waiting, 2) if can_join(set(pair), group)]
        step = set().union(*(singles or pairs))
        if not step:
            break
        group = group | step
        steps.append(step)
    assert steps == [{"Priya"}, {"Dev"}, {"Sana", "Imran"}, {"Jignesh"}, {"Nisha"}]


def can_join(new, group):
    total = group | new
    return all(
        set(ANSWERS[name].get("needs_people", [])) <= total
        and ANSWERS[name].get("needs_total", 0) <= len(total)
        for name in new
    )


def test_sample_answers_make_sense(client):  # noqa: F811
    party, _ = open_demo(client)
    event = party.get()
    diets = {dish["id"]: dish["diet"] for dish in event["menu"]}
    assert 6 <= len(diets) <= 8
    assert set(diets.values()) == {"nonveg", "veg", "jain"}
    assert {p["diet"] for p in event["people"]} == {"nonveg", "veg", "jain"}
    assert {p["hunger"] for p in event["people"]} == {"small", "normal", "large"}
    for person in event["people"]:
        assert all(diets[dish_id] in CAN_EAT[person["diet"]] for dish_id in person["liked"])
        assert not set(person["liked"]) & set(person["avoided"])
        assert set(person["avoided"]) <= set(diets)


def test_next_sunday():
    day = datetime.strptime(next_sunday(), "%Y-%m-%dT%H:%M")
    assert day.strftime("%A %H:%M") == "Sunday 13:00"
    assert day > datetime.now()
    assert sample_event().when == next_sunday()


def built(function, *args) -> bool:
    try:
        function(*args)
    except NotImplementedError:
        return False
    return True


@pytest.mark.skipif(not built(resolver.resolve, []), reason="resolver is not merged yet")
def test_chain_with_the_real_resolver(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(main, "resolve", resolver.resolve)
    check_chain(client)


@pytest.mark.skipif(
    not (built(resolver.resolve, []) and built(order.plan_order, [], [], 0, 0, 0)),
    reason="resolver and planner are not merged yet",
)
def test_real_plan_fits_the_budget(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(main, "resolve", resolver.resolve)
    monkeypatch.setattr(main, "plan_order", order.plan_order)
    party, _ = open_demo(client)
    assert party.order().json()["status"] == "ok"
    party = check_chain(client)
    plan = party.order().json()
    assert plan["status"] == "ok"
    assert len(plan["shares"]) == 10
    assert party.patch(plan_confirmed=True).json()["plan"] == plan
