"""Defects found by the independent review. Each test fails until its defect is fixed."""

import pytest
from fastapi.testclient import TestClient
from test_store import TABLE, table  # noqa: F401  (table is a fixture)

from app import main
from app.models import Dish, Person
from app.order import plan_order
from app.store import DynamoStore, MemoryStore

EVENT = {"title": "Lunch", "host_name": "Meera", "budget_rupees": 1000}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "store", MemoryStore())
    return TestClient(main.app, raise_server_exceptions=False)


def test_name_made_of_control_characters_is_bad_input_not_a_crash(client):
    event_id = client.post("/events", json=EVENT).json()["event_id"]
    assert client.post(f"/events/{event_id}/people", json={"name": "\x1c"}).status_code == 422
    assert client.post("/events", json={**EVENT, "names": ["\x1c"]}).status_code == 422


@pytest.mark.parametrize("name", ["\u200b", "\u3164", "\u2060\u200d"])
def test_invisible_name_is_refused(client, name):
    event_id = client.post("/events", json=EVENT).json()["event_id"]
    assert client.post(f"/events/{event_id}/people", json={"name": name}).status_code == 422


@pytest.mark.parametrize("twin", ["Jose\u0301", "Jos\u00e9\u200b", "\u2060Jos\u00e9"])
def test_names_that_look_the_same_are_the_same(client, twin):
    event_id = client.post("/events", json={**EVENT, "names": ["Jos\u00e9"]}).json()["event_id"]
    assert client.post(f"/events/{event_id}/people", json={"name": twin}).status_code == 409


def test_tiny_tax_does_not_crash_dynamodb(table, monkeypatch):  # noqa: F811
    monkeypatch.setattr(main, "store", DynamoStore(TABLE))
    client = TestClient(main.app, raise_server_exceptions=False)
    assert client.post("/events", json={**EVENT, "tax_percent": 1e-200}).status_code in (201, 422)


def test_reason_does_not_blame_the_budget_when_the_limit_is_twenty_of_a_dish():
    menu = [
        Dish(id="jamun", name="Jamun", price_rupees=1, portions_quarters=1, diet="jain"),
        Dish(id="rice", name="Rice", price_rupees=1, portions_quarters=8, diet="jain"),
    ]
    guests = [Person(id=f"p{i}", name=f"P{i}", liked=["jamun"]) for i in range(10)]
    plan = plan_order(menu, guests, 1_000_000, 0, 0)
    assert plan.total_paise == 2300 and plan.lowest_liked_share == 0.5
    assert "budget" not in plan.reason  # a bigger budget cannot help here
