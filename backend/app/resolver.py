"""Works out who is really going. Owner: Agent A. See docs/SPEC.md section 6.1."""

from collections.abc import Sequence
from typing import NamedTuple

from .models import Person, Status


class Resolution(NamedTuple):
    status: Status
    reason: str


def resolve(people: Sequence[Person]) -> dict[str, Resolution]:
    """Return a status and a plain reason for every person id."""
    raise NotImplementedError
