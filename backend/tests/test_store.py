"""Both stores must behave the same, so most tests run on each."""

import threading
import time
from decimal import Decimal

import boto3
import pytest
from boto3.dynamodb.conditions import Key
from moto import mock_aws

from app.models import Dish, Event, OrderPlan, Person, Share
from app.store import KEEP_SECONDS, DynamoStore, MemoryStore, Snapshot, make_store

TABLE = "test-table"


@pytest.fixture
def table(monkeypatch):
    """A pretend DynamoDB table. The fake keys make sure real AWS is never called."""
    for name in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
        monkeypatch.setenv(name, "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-2")
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    with mock_aws():
        yield boto3.resource("dynamodb").create_table(
            TableName=TABLE,
            BillingMode="PAY_PER_REQUEST",
            KeySchema=[
                {"AttributeName": "PK", "KeyType": "HASH"},
                {"AttributeName": "SK", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "PK", "AttributeType": "S"},
                {"AttributeName": "SK", "AttributeType": "S"},
            ],
        )


@pytest.fixture(params=["memory", "dynamodb"])
def store(request):
    if request.param == "memory":
        return MemoryStore()
    request.getfixturevalue("table")
    return DynamoStore(TABLE)


def sample(people: int = 2, **event) -> Snapshot:
    fields = {
        "id": "event-1",
        "title": "Lunch",
        "host_name": "Asha",
        "host_is_treating": False,
        "when": "",
        "place": "",
        "note": "",
        "budget_rupees": 1000,
        "tax_percent": 12.5,
        "fee_rupees": 0,
        "menu": [Dish(id="d1", name="Dal", price_rupees=100, portions_quarters=4, diet="jain")],
        "organiser_token_hash": "hash",
    }
    # Ids count down, so sorting by id would give the wrong order.
    ids = [f"p{99 - number}" for number in range(people)]
    return Snapshot(
        Event(**(fields | event)), {i: Person(id=i, name=f"Person {i}") for i in ids}
    )


def test_what_is_saved_comes_back(store):
    share = Share(person_id="p99", name="A", portions=[], total_quarters=4, liked_share=1 / 3)
    snapshot = sample(5, plan=OrderPlan(status="ok", reason="Fine", shares=[share]))
    snapshot.plan_inputs = "abc"
    store.create(snapshot)
    loaded = store.load("event-1")
    assert loaded.event == snapshot.event
    assert isinstance(loaded.event.tax_percent, float)
    assert list(loaded.people.items()) == list(snapshot.people.items())
    assert loaded.plan_inputs == "abc"
    assert loaded.expires_at == snapshot.expires_at


def test_unknown_event_is_none(store):
    assert store.load("nope") is None


def test_expired_event_is_gone(store):
    snapshot = sample()
    snapshot.expires_at = int(time.time()) - 1
    store.create(snapshot)
    assert store.load("event-1") is None


def test_second_save_of_the_same_version_is_refused(store):
    store.create(sample())
    first, second = store.load("event-1"), store.load("event-1")
    first.people["p99"].edit_token_hash = "first"
    second.people["p99"].edit_token_hash = "second"
    assert store.save(first, first.people["p99"]) is True
    assert store.save(second, second.people["p99"]) is False
    assert store.load("event-1").people["p99"].edit_token_hash == "first"


def test_lock_beats_an_answer_that_was_loaded_before_it(store):
    store.create(sample())
    locking, answering = store.load("event-1"), store.load("event-1")
    locking.event.locked = True
    assert store.save(locking)
    assert store.save(answering, answering.people["p99"]) is False


def test_save_writes_only_the_person_it_was_given(store):
    store.create(sample())
    snapshot = store.load("event-1")
    snapshot.people["p98"].name = "Changed by mistake"
    snapshot.people["p99"].answer = "yes"
    assert store.save(snapshot, snapshot.people["p99"])
    people = store.load("event-1").people
    assert people["p99"].answer == "yes"
    assert people["p98"].name == "Person p98"


def test_new_people_go_last_and_several_saves_in_a_row_work(store):
    store.create(sample())
    for person_id in ("p50", "p01"):
        snapshot = store.load("event-1")
        assert store.save(snapshot, Person(id=person_id, name=person_id))
    assert list(store.load("event-1").people) == ["p99", "p98", "p50", "p01"]


def test_loaded_data_is_a_copy():
    store = MemoryStore()
    store.create(sample())
    store.load("event-1").people["p99"].name = "Changed"
    assert store.load("event-1").people["p99"].name == "Person p99"


def test_only_one_thread_wins_in_memory():
    store = MemoryStore()
    store.create(sample())
    start = threading.Barrier(20)
    results = []

    def race():
        snapshot = store.load("event-1")
        start.wait()
        results.append(store.save(snapshot, snapshot.people["p99"]))

    threads = [threading.Thread(target=race) for _ in range(20)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert results.count(True) == 1


# DynamoDB only


def test_dynamo_items_have_the_agreed_keys_and_expiry(table):
    DynamoStore(TABLE).create(sample(40))
    items = table.query(KeyConditionExpression=Key("PK").eq("EVENT#event-1"))["Items"]
    assert len(items) == 41
    assert {item["SK"].split("#")[0] for item in items} == {"META", "PERSON"}
    for item in items:
        assert isinstance(item["expires_at"], Decimal)
        assert abs(int(item["expires_at"]) - time.time() - KEEP_SECONDS) < 60


def test_dynamo_create_is_all_or_nothing(table):
    store = DynamoStore(TABLE)
    store.create(sample(1))
    with pytest.raises(store._client.exceptions.TransactionCanceledException):
        store.create(sample(3))
    assert len(table.scan()["Items"]) == 2


def test_dynamo_reads_every_page(table):
    """One page of a query is at most 1 MB, so make the event bigger than that."""
    store = DynamoStore(TABLE)
    snapshot = sample(0)
    store.create(snapshot)
    for number in range(8):
        snapshot = store.load("event-1")
        note = "x" * 200_000
        assert store.save(snapshot, Person(id=f"p{number}", name="Big", food_note=note))
    assert "LastEvaluatedKey" in table.query(KeyConditionExpression=Key("PK").eq("EVENT#event-1"))
    assert len(store.load("event-1").people) == 8


def test_dynamo_half_seen_save_cannot_be_built_on(table):
    """Put one person back to how they were, as a query during a save might see them."""
    store = DynamoStore(TABLE)
    store.create(sample())
    key = {"PK": "EVENT#event-1", "SK": "PERSON#p99"}
    old = table.get_item(Key=key)["Item"]
    snapshot = store.load("event-1")
    assert store.save(snapshot, snapshot.people["p99"])
    table.put_item(Item=old)
    half = store.load("event-1")
    assert len(half.people) == 2
    assert store.save(half) is False


def test_dynamo_other_failures_are_not_hidden(table):
    store = DynamoStore(TABLE)
    store.create(sample())
    snapshot = store.load("event-1")
    table.delete()
    with pytest.raises(store._client.exceptions.ResourceNotFoundException):
        store.save(snapshot)


def test_store_is_chosen_by_environment(table, monkeypatch):
    monkeypatch.delenv("STORE", raising=False)
    assert isinstance(make_store(), MemoryStore)
    monkeypatch.setenv("STORE", "dynamodb")
    monkeypatch.setenv("TABLE_NAME", TABLE)
    assert isinstance(make_store(), DynamoStore)
