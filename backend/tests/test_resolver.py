import random
from collections import Counter
from itertools import combinations

import pytest

from app.models import Person
from app.resolver import resolve


def person(name, answer, needs=(), total=0):
    """In these tests the id is the lower-case name."""
    return Person(
        id=name.lower(),
        name=name,
        answer=answer,
        needs_people=[n.lower() for n in needs],
        needs_total=total,
    )


def who_is_in(people):
    return {i for i, result in resolve(people).items() if result.status == "in"}


# The table in docs/SPEC.md section 6.1

TABLE = {
    "mutual": ([person("A", "if", "B"), person("B", "if", "A")], "ab"),
    "chain": ([person("A", "yes"), person("B", "if", "A"), person("C", "if", "B")], "abc"),
    "chain drops": ([person("A", "no"), person("B", "if", "A"), person("C", "if", "B")], ""),
    "minimum not met": (
        [person("A", "yes"), person("B", "yes"), person("C", "if", total=4)],
        "ab",
    ),
    "minimum met together": (
        [person("A", "yes"), person("B", "if", total=3), person("C", "if", total=3)],
        "abc",
    ),
    "broken loop": ([person("A", "if", "B"), person("B", "if", "AC"), person("C", "no")], ""),
    "no reply": ([person("A", "if", "Z"), person("B", "yes"), person("Z", "none")], "b"),
}


@pytest.mark.parametrize("people, expected", TABLE.values(), ids=TABLE.keys())
def test_table(people, expected):
    assert who_is_in(people) == set(expected)


def test_both_conditions_must_hold():
    a, b = person("A", "yes"), person("B", "yes")
    assert "c" in who_is_in([a, b, person("C", "if", "A", total=3)])
    assert "c" not in who_is_in([a, b, person("C", "if", "A", total=4)])
    assert "c" not in who_is_in([a, b, person("D", "no"), person("C", "if", "D", total=3)])


def test_nobody_invited():
    assert resolve([]) == {}


# Random comparison with brute force


def random_people(rng):
    names = "ABCDEF"[: rng.randint(1, 6)]
    people = []
    for name in names:
        answer = rng.choice(["yes", "no", "none", "if", "if", "if"])
        needs, total = [], 0
        if answer == "if":
            others = [n for n in names if n != name]
            kind = rng.choice(["people", "total", "both"]) if others else "total"
            if kind != "total":
                needs = rng.sample(others, rng.randint(1, min(2, len(others))))
            if kind != "people":
                total = rng.randint(1, len(names) + 1)
        people.append(person(name, answer, needs, total))
    return people


def brute_force(people):
    """Try every group, largest first. Return all valid groups of the largest valid size."""
    for size in range(len(people), -1, -1):
        valid = []
        for group in combinations(people, size):
            ids = {p.id for p in group}
            everyone_fits = all(
                p.answer == "yes"
                or p.answer == "if"
                and all(n in ids for n in p.needs_people)
                and size >= p.needs_total
                for p in group
            )
            if everyone_fits:
                valid.append(ids)
        if valid:
            return valid
    raise AssertionError("the empty group is always valid")


def test_matches_brute_force_and_ignores_input_order():
    rng = random.Random(61)
    seen = Counter()
    for _ in range(3000):
        people = random_people(rng)
        assert brute_force(people) == [who_is_in(people)], people

        shuffled = rng.sample(people, len(people))
        assert resolve(shuffled) == resolve(people), people

        for p in people:
            seen[p.answer, bool(p.needs_people), p.needs_total > 0] += 1
        seen.update(result.status for result in resolve(people).values())

    # Make sure the random cases really covered everything.
    for answer in ("yes", "no", "none"):
        assert seen[answer, False, False] > 100
    for conditions in ((True, False), (False, True), (True, True)):
        assert seen["if", *conditions] > 100
    for status in ("in", "waiting", "out", "no_reply"):
        assert seen[status] > 100


# Reasons shown to guests

RAHUL, ASHA, DEV = person("Rahul", "yes"), person("Asha", "yes"), person("Dev", "yes")
NO_RAHUL = person("Rahul", "no")
LATE_RAHUL, LATE_ASHA = person("Rahul", "none"), person("Asha", "none")
FIVE = ["Rahul", "Asha", "Dev", "Meera", "Zoya"]


@pytest.mark.parametrize(
    "me, others, status, reason",
    [
        (person("Me", "yes"), [], "in", "Said yes"),
        (person("Me", "no"), [], "out", "Said no"),
        (person("Me", "none"), [], "no_reply", "No reply yet"),
        # Condition met
        (person("Me", "if", ["Rahul"]), [RAHUL], "in", "Rahul is coming"),
        (person("Me", "if", ["Rahul", "Asha"]), [RAHUL, ASHA], "in", "Rahul and Asha are coming"),
        (person("Me", "if", total=2), [RAHUL, ASHA], "in", "At least 2 people are coming"),
        (person("Me", "if", total=1), [], "in", "At least 1 person is coming"),
        (
            person("Me", "if", ["Rahul"], total=3),
            [RAHUL, ASHA],
            "in",
            "Rahul is coming. At least 3 people are coming",
        ),
        # Waiting for people
        (person("Me", "if", ["Rahul"]), [LATE_RAHUL], "waiting", "Waiting for Rahul"),
        (
            person("Me", "if", ["Rahul", "Asha"]),
            [LATE_RAHUL, LATE_ASHA],
            "waiting",
            "Waiting for Rahul and Asha",
        ),
        (person("Me", "if", ["Rahul", "Asha"]), [RAHUL, LATE_ASHA], "waiting", "Waiting for Asha"),
        (person("Me", "if", ["Rahul"]), [NO_RAHUL], "waiting", "Rahul is not coming"),
        (
            person("Me", "if", ["Asha", "Rahul"]),
            [NO_RAHUL, person("Asha", "no")],
            "waiting",
            "Asha and Rahul are not coming",
        ),
        # Waiting for numbers. The count includes the person themself.
        (person("Me", "if", total=3), [RAHUL], "waiting", "Needs 1 more person"),
        (person("Me", "if", total=4), [RAHUL], "waiting", "Needs 2 more people"),
        # Several conditions fail
        (
            person("Me", "if", ["Asha", "Rahul"], total=4),
            [NO_RAHUL, LATE_ASHA, DEV],
            "waiting",
            "Rahul is not coming. Waiting for Asha. Needs 2 more people",
        ),
        # Only the number is met, so only the missing person is mentioned
        (person("Me", "if", ["Asha"], total=2), [RAHUL, LATE_ASHA], "waiting", "Waiting for Asha"),
        # Long lists
        (
            person("Me", "if", FIVE[:3]),
            [person(n, "none") for n in FIVE],
            "waiting",
            "Waiting for Rahul, Asha and Dev",
        ),
        (
            person("Me", "if", FIVE),
            [person(n, "none") for n in FIVE],
            "waiting",
            "Waiting for Rahul, Asha and 3 others",
        ),
    ],
)
def test_reason(me, others, status, reason):
    assert resolve([me, *others])["me"] == (status, reason)


def test_two_waiting_people_do_not_count_each_other():
    people = [RAHUL, person("B", "if", total=4), person("C", "if", total=4)]
    result = resolve(people)
    assert result["b"] == result["c"] == ("waiting", "Needs 2 more people")


def test_unknown_id_fails_the_condition_without_crashing():
    result = resolve([person("Me", "if", ["Ghost"])])["me"]
    assert result == ("waiting", "Waiting for someone not on the list")
