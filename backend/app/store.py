"""Saves events, in memory or in DynamoDB. Owner: Agent C. See docs/SPEC.md section 5.

Both stores work the same way. Load a snapshot, change it, then save it. A save only
works if nobody else saved the same event in between, which is checked with a version
number. The caller loads again and retries if it did not work. This one rule covers two
people claiming one name, the 40 person limit, the lock and out of date plans.
"""

import copy
import json
import os
import threading
import time
from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal

from .models import Event, Person

KEEP_SECONDS = 30 * 24 * 60 * 60


@dataclass
class Snapshot:
    """Everything saved about one event."""

    event: Event
    people: dict[str, Person]  # in the order they were added
    plan_inputs: str | None = None  # fingerprint of what the plan was made from
    version: int = 1
    expires_at: int = field(default_factory=lambda: int(time.time()) + KEEP_SECONDS)
    person_versions: dict[str, int] = field(default_factory=dict)  # only DynamoStore uses this


class MemoryStore:
    """For local use and tests. Everything is lost on restart."""

    def __init__(self):
        self._events: dict[str, Snapshot] = {}
        self._lock = threading.Lock()
        self._searches: Counter[str] = Counter()

    def create(self, snapshot: Snapshot) -> None:
        with self._lock:
            self._events[snapshot.event.id] = copy.deepcopy(snapshot)

    def load(self, event_id: str) -> Snapshot | None:
        with self._lock:
            snapshot = copy.deepcopy(self._events.get(event_id))
        return snapshot if snapshot and snapshot.expires_at > time.time() else None

    def save(self, snapshot: Snapshot, person: Person | None = None) -> bool:
        """Save the event and one changed person. False if someone else saved first."""
        with self._lock:
            current = self._events[snapshot.event.id]
            if current.version != snapshot.version:
                return False
            saved = copy.deepcopy(snapshot)
            saved.version += 1
            saved.people = current.people
            if person:
                saved.people[person.id] = person.model_copy(deep=True)
            self._events[snapshot.event.id] = saved
            return True

    def take_search(self, limit: int, kind: str = "SEARCHES") -> bool:
        """Count one paid call of this kind. False if today's are used up."""
        with self._lock:
            if self._searches[kind + today()] >= limit:
                return False
            self._searches[kind + today()] += 1
            return True


def today() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime())


def to_item(model: Event | Person) -> dict:
    """DynamoDB takes Decimal, not float."""
    return json.loads(model.model_dump_json(), parse_float=Decimal)


class DynamoStore:
    """One table. PK is EVENT#<id>. SK is META or PERSON#<id>.

    One more item a day, PK SEARCHES#<date>, counts restaurant searches.
    """

    def __init__(self, table_name: str):
        import boto3
        from botocore.config import Config

        config = Config(
            connect_timeout=2, read_timeout=3, retries={"total_max_attempts": 3, "mode": "standard"}
        )
        self._name = table_name
        # The client of a resource turns Python values into DynamoDB values by itself.
        self._client = boto3.resource("dynamodb", config=config).meta.client

    def _put(self, snapshot: Snapshot, sort_key: str, **values) -> dict:
        item = {
            "PK": f"EVENT#{snapshot.event.id}",
            "SK": sort_key,
            "expires_at": snapshot.expires_at,
            **values,
        }
        return {"Put": {"TableName": self._name, "Item": item}}

    def _put_meta(self, snapshot: Snapshot, version: int, person_versions: dict) -> dict:
        return self._put(
            snapshot,
            "META",
            version=version,
            people=[[person_id, number] for person_id, number in person_versions.items()],
            plan_inputs=snapshot.plan_inputs,
            data=to_item(snapshot.event),
        )

    def _put_person(self, snapshot: Snapshot, version: int, person: Person) -> dict:
        return self._put(snapshot, f"PERSON#{person.id}", version=version, data=to_item(person))

    def create(self, snapshot: Snapshot) -> None:
        """All or nothing. At most 41 items, and a transaction can hold 100."""
        version = snapshot.version
        meta = self._put_meta(snapshot, version, dict.fromkeys(snapshot.people, version))
        meta["Put"]["ConditionExpression"] = "attribute_not_exists(PK)"
        people = [self._put_person(snapshot, version, p) for p in snapshot.people.values()]
        self._client.transact_write_items(TransactItems=[meta, *people])

    def load(self, event_id: str) -> Snapshot | None:
        pages = self._client.get_paginator("query").paginate(
            TableName=self._name,
            KeyConditionExpression="PK = :pk",
            ExpressionAttributeValues={":pk": f"EVENT#{event_id}"},
            ConsistentRead=True,
        )
        items = {item["SK"]: item for page in pages for item in page["Items"]}
        meta = items.pop("META", None)
        # DynamoDB can take days to delete an expired item.
        if not meta or meta["expires_at"] <= time.time():
            return None
        expected = {person_id: int(number) for person_id, number in meta["people"]}
        found = {item["data"]["id"]: int(item["version"]) for item in items.values()}
        people = {item["data"]["id"]: Person(**item["data"]) for item in items.values()}
        return Snapshot(
            event=Event(**meta["data"]),
            people={person_id: people[person_id] for person_id in expected if person_id in people},
            plan_inputs=meta["plan_inputs"],
            # A query can see only half of a save that is still running. Such a snapshot
            # is fine to show, but version 0 never matches, so it can never be saved.
            version=int(meta["version"]) if found == expected else 0,
            expires_at=int(meta["expires_at"]),
            person_versions=expected,
        )

    def save(self, snapshot: Snapshot, person: Person | None = None) -> bool:
        """Save the event and one changed person. False if someone else saved first."""
        version = snapshot.version + 1
        person_versions = dict(snapshot.person_versions)
        if person:
            person_versions[person.id] = version
        meta = self._put_meta(snapshot, version, person_versions)
        meta["Put"]["ConditionExpression"] = "version = :old"
        meta["Put"]["ExpressionAttributeValues"] = {":old": snapshot.version}
        writes = [meta]
        if person:
            writes.append(self._put_person(snapshot, version, person))
        try:
            self._client.transact_write_items(TransactItems=writes)
        except self._client.exceptions.TransactionCanceledException as error:
            codes = {reason["Code"] for reason in error.response["CancellationReasons"]}
            if codes <= {"None", "ConditionalCheckFailed", "TransactionConflict"}:
                return False
            raise
        return True

    def take_search(self, limit: int, kind: str = "SEARCHES") -> bool:
        """Count one paid call of this kind. False if today's are used up."""
        try:
            # One step in the database, so requests at the same moment cannot pass the limit.
            self._client.update_item(
                TableName=self._name,
                Key={"PK": f"{kind}#{today()}", "SK": "COUNT"},
                UpdateExpression="SET expires_at = :end ADD used :one",
                ConditionExpression="attribute_not_exists(used) OR used < :limit",
                ExpressionAttributeValues={
                    ":one": 1,
                    ":limit": limit,
                    ":end": int(time.time()) + 2 * 24 * 60 * 60,
                },
            )
        except self._client.exceptions.ConditionalCheckFailedException:
            return False
        return True


def make_store() -> MemoryStore | DynamoStore:
    if os.environ.get("STORE", "memory") == "dynamodb":
        return DynamoStore(os.environ["TABLE_NAME"])
    return MemoryStore()
