"""Works out who is really going. Owner: Agent A. See docs/SPEC.md section 6.1."""

from collections.abc import Sequence
from typing import NamedTuple

from .models import Person, Status


class Resolution(NamedTuple):
    status: Status
    reason: str


def resolve(people: Sequence[Person]) -> dict[str, Resolution]:
    """Return a status and a plain reason for every person id."""
    by_id = {p.id: p for p in people}
    group = _largest_group(people)
    return {p.id: _explain(p, group, by_id) for p in people}


def _largest_group(people: Sequence[Person]) -> set[str]:
    """Start with everyone who might come, then drop unmet conditions until nothing changes."""
    possible = [p for p in people if p.answer in ("yes", "if")]
    while True:
        group = {p.id for p in possible}
        still_in = [p for p in possible if p.answer == "yes" or _condition_holds(p, group)]
        if len(still_in) == len(possible):
            return group
        possible = still_in


def _condition_holds(person: Person, group: set[str]) -> bool:
    """The group includes the person, so needs_total counts them too."""
    return set(person.needs_people) <= group and len(group) >= person.needs_total


def _explain(person: Person, group: set[str], by_id: dict[str, Person]) -> Resolution:
    if person.answer == "yes":
        return Resolution("in", "Said yes")
    if person.answer == "no":
        return Resolution("out", "Said no")
    if person.answer == "none":
        return Resolution("no_reply", "No reply yet")
    if person.id in group:
        return Resolution("in", _why_in(person, by_id))
    return Resolution("waiting", _why_waiting(person, group, by_id))


def _why_in(person: Person, by_id: dict[str, Person]) -> str:
    reasons = []
    if person.needs_people:
        reasons.append(_is_or_are(_names(person.needs_people, by_id), "coming"))
    if person.needs_total:
        people = "1 person is" if person.needs_total == 1 else f"{person.needs_total} people are"
        reasons.append(f"At least {people} coming")
    return ". ".join(reasons) or "No condition to wait for"


def _why_waiting(person: Person, group: set[str], by_id: dict[str, Person]) -> str:
    missing = [i for i in person.needs_people if i not in group]
    said_no = [i for i in missing if i in by_id and by_id[i].answer == "no"]
    undecided = [i for i in missing if i not in said_no]
    # The group leaves out a waiting person, so add 1 for them.
    more = person.needs_total - (len(group) + 1)

    reasons = []
    if said_no:
        reasons.append(_is_or_are(_names(said_no, by_id), "not coming"))
    if undecided:
        reasons.append(f"Waiting for {_join(_names(undecided, by_id))}")
    if more > 0:
        reasons.append(f"Needs {more} more {'person' if more == 1 else 'people'}")
    return ". ".join(reasons)


def _names(ids: list[str], by_id: dict[str, Person]) -> list[str]:
    """Names without repeats, in the order the person chose them."""
    return [by_id[i].name if i in by_id else "someone not on the list" for i in dict.fromkeys(ids)]


def _is_or_are(names: list[str], what: str) -> str:
    return f"{_join(names)} {'is' if len(names) == 1 else 'are'} {what}"


def _join(names: list[str]) -> str:
    """Rahul / Rahul and Asha / Rahul, Asha and Dev / Rahul, Asha and 3 others."""
    if len(names) > 3:
        names = [*names[:2], f"{len(names) - 2} others"]
    if len(names) == 1:
        return names[0]
    return f"{', '.join(names[:-1])} and {names[-1]}"
