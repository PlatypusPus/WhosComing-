"""Every call and every error, on both stores. The resolver and planner are stand-ins."""

import json
import logging
import threading
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from test_store import TABLE, table  # noqa: F401  (table is a fixture)

from app import main
from app.models import OrderLine, OrderPlan
from app.resolver import Resolution
from app.store import DynamoStore, MemoryStore

ORIGIN = "http://localhost:5173"
JSON = {"Content-Type": "application/json"}
NOTE = "secret-note no egg"
MENU = [
    {"id": "dal", "name": "Dal", "price_rupees": 100, "portions_quarters": 4, "diet": "jain"},
    {"id": "egg", "name": "Egg curry", "price_rupees": 150, "portions_quarters": 4, "diet": "nonveg"},
]


def simple_resolve(people):
    """Stand-in with the rule from section 6.1: keep removing whoever's condition fails."""
    group = {p.id for p in people if p.answer in ("yes", "if")}
    while True:
        keep = {
            p.id
            for p in people
            if p.id in group and set(p.needs_people) <= group and p.needs_total <= len(group)
        }
        if keep == group:
            break
        group = keep
    names = {"yes": "in", "if": "waiting", "no": "out", "none": "no_reply"}
    return {
        p.id: Resolution("in" if p.id in group else names[p.answer], "A reason") for p in people
    }


def simple_plan(menu, guests, budget_rupees, tax_percent, fee_rupees):
    if budget_rupees < 100:
        return OrderPlan(status="over_budget", reason="Too little", minimum_paise=10_000)
    line = OrderLine(dish_id="dal", name="Dal", count=len(guests), cost_paise=10_000)
    return OrderPlan(status="ok", reason="Fine", lines=[line], lowest_liked_share=1 / 3)


@pytest.fixture
def stand_ins(monkeypatch):
    monkeypatch.setattr(main, "resolve", simple_resolve)
    monkeypatch.setattr(main, "plan_order", simple_plan)
    monkeypatch.setenv("NOTES", "fake")


@pytest.fixture(params=["memory", "dynamodb"])
def client(request, stand_ins, monkeypatch):
    if request.param == "memory":
        store = MemoryStore()
    else:
        request.getfixturevalue("table")
        store = DynamoStore(TABLE)
    monkeypatch.setattr(main, "store", store)
    return TestClient(main.app)


class Party:
    """One event with shortcuts for the calls."""

    def __init__(self, client, names=("Asha", "Ravi"), **fields):
        self.client = client
        body = {"title": "Lunch", "host_name": "Asha", "budget_rupees": 1000, "menu": MENU}
        made = client.post("/events", json=body | {"names": list(names)} | fields)
        assert made.status_code == 201, made.text
        self.url = f"/events/{made.json()['event_id']}"
        self.token = made.json()["organiser_token"]

    def get(self):
        response = self.client.get(self.url)
        assert response.status_code == 200
        return response.json()

    def person(self, name):
        return next(p for p in self.get()["people"] if p["name"] == name)

    def join(self, **body):
        return self.client.post(f"{self.url}/people", json=body)

    def claim(self, name):
        joined = self.join(person_id=self.person(name)["id"])
        assert joined.status_code == 201
        return joined.json()

    def answer(self, who, **body):
        return self.client.put(
            f"{self.url}/people/{who['person_id']}",
            json={"answer": "yes"} | body,
            headers={"X-Edit-Token": who["edit_token"]},
        )

    def note(self, who, text):
        return self.client.post(
            f"{self.url}/people/{who['person_id']}/note",
            json={"note": text},
            headers={"X-Edit-Token": who["edit_token"]},
        )

    def patch(self, **body):
        headers = {"X-Organiser-Token": self.token}
        return self.client.patch(self.url, json=body, headers=headers)

    def order(self):
        return self.client.post(f"{self.url}/order", headers={"X-Organiser-Token": self.token})


def check_error(response, code, words=""):
    assert response.status_code == code, response.text
    assert list(response.json()) == ["detail"]
    assert isinstance(response.json()["detail"], str)
    assert words in response.json()["detail"]


# Creating and reading


def test_create_and_read(client):
    party = Party(client, names=["  Asha   Rao ", "Ravi"], tax_percent=12.5, place="Cafe")
    event = party.get()
    assert [p["name"] for p in event["people"]] == ["Asha Rao", "Ravi"]
    assert event["tax_percent"] == 12.5
    assert event["place"] == "Cafe"
    assert event["menu"] == MENU
    assert (event["headcount"], event["locked"], event["is_sample"]) == (0, False, False)
    assert (event["plan"], event["plan_confirmed"]) == (None, False)
    assert event["people"][0]["claimed"] is False
    assert event["people"][0]["status"] == "no_reply"
    assert len(event["id"]) >= 22 and len(party.token) >= 22  # 128 bits or more


def test_create_with_forty_people(client):
    names = [f"Guest {number}" for number in range(40)]
    assert [p["name"] for p in Party(client, names=names).get()["people"]] == names


GOOD = {"title": "Lunch", "host_name": "Asha", "budget_rupees": 1000}


@pytest.mark.parametrize(
    "change, words",
    [
        ({"title": "  "}, "title"),
        ({"budget_rupees": -1}, "budget rupees"),
        ({"budget_rupees": None}, "budget rupees"),
        ({"names": ["Ravi", " rAVI "]}, "Each name"),
        ({"names": ["A  B", "a b"]}, "Each name"),
        ({"names": [str(number) for number in range(41)]}, "names"),
        ({"menu": [MENU[0], MENU[0]]}, "Each dish"),
        ({"menu": [MENU[0] | {"price_rupees": -5}]}, "menu price rupees"),
        ({"note": "x" * 301}, "note"),
        ({"surprise-field": 1}, "do not know"),
        ({"title": "\ud800"}, "title"),
        ({"\ud800": 1}, "the request"),
    ],
)
def test_create_bad_input(client, change, words):
    response = client.post("/events", content=json.dumps(GOOD | change), headers=JSON)
    check_error(response, 422, words)


@pytest.mark.parametrize(
    "body",
    [
        "{not json",
        "",
        "[]",
        "null",
        b"\xff\xfe\xfa",
        '{"title": "a", "host_name": "b", "budget_rupees": 1, "tax_percent": NaN}',
        "[" * 30_000,
    ],
)
def test_unreadable_bodies(client, body):
    check_error(client.post("/events", content=body, headers=JSON), 422)


def test_unknown_event_and_address(client):
    check_error(client.get("/events/nope"), 404, "could not find that event")
    check_error(client.get("/events/" + "x" * 5000), 404)
    check_error(client.get("/nowhere"), 404)
    check_error(client.delete("/events"), 405)
    check_error(client.post("/events/nope/people", json={"name": "A"}), 404)
    check_error(client.post("/events/nope/order"), 404)
    check_error(client.patch("/events/nope", json={}), 404)
    check_error(client.put("/events/nope/people/a", json={"answer": "yes"}), 404)
    check_error(client.post("/events/nope/people/a/note", json={"note": ""}), 404)


# Tokens


@pytest.mark.parametrize("token", [None, "", "wrong", "edit"])
def test_organiser_calls_need_the_organiser_token(client, token):
    party = Party(client)
    asha = party.claim("Asha")
    if token == "edit":
        token = asha["edit_token"]
    headers = {} if token is None else {"X-Organiser-Token": token}
    check_error(client.patch(party.url, json={"locked": True}, headers=headers), 403)
    check_error(client.post(f"{party.url}/order", headers=headers), 403)
    assert party.get()["locked"] is False


@pytest.mark.parametrize("token", [None, "", "wrong", "other person", "organiser"])
def test_guest_calls_need_that_persons_token(client, token):
    party = Party(client)
    asha, ravi = party.claim("Asha"), party.claim("Ravi")
    token = {"other person": ravi["edit_token"], "organiser": party.token}.get(token, token)
    headers = {} if token is None else {"X-Edit-Token": token}
    url = f"{party.url}/people/{asha['person_id']}"
    check_error(client.put(url, json={"answer": "yes"}, headers=headers), 403)
    check_error(client.post(f"{url}/note", json={"note": "no egg"}, headers=headers), 403)
    assert party.person("Asha")["answer"] == "none"


def test_unclaimed_person_cannot_be_answered_for(client):
    party = Party(client)
    who = {"person_id": party.person("Asha")["id"], "edit_token": ""}
    check_error(party.answer(who), 403)


def test_token_from_another_event_does_not_work(client):
    first, second = Party(client), Party(client)
    second.token = first.token
    check_error(second.patch(locked=True), 403)


def test_nothing_secret_is_ever_returned(client):
    party = Party(client)
    asha = party.claim("Asha")
    answers = [party.answer(asha, food_note=NOTE), party.order(), party.patch(plan_confirmed=True)]
    answers.append(client.get(party.url))
    for response in answers:
        assert response.status_code == 200
        for secret in ("token", "hash", "food_note", "secret-note", "plan_inputs"):
            assert secret not in response.text
        for value in (party.token, asha["edit_token"]):
            assert value not in response.text
            assert main.hash_token(value) not in response.text


def test_only_hashes_are_stored(client):
    party = Party(client)
    asha = party.claim("Asha")
    saved = main.store.load(party.get()["id"])
    assert saved.event.organiser_token_hash == main.hash_token(party.token)
    assert party.token not in str(saved) and asha["edit_token"] not in str(saved)


# Joining


def test_claim_and_add(client):
    party = Party(client)
    party.claim("Asha")
    added = party.join(name="  Zoya   Khan ")
    assert added.status_code == 201
    people = party.get()["people"]
    assert [(p["name"], p["claimed"]) for p in people] == [
        ("Asha", True),
        ("Ravi", False),
        ("Zoya Khan", True),
    ]
    assert people[2]["id"] == added.json()["person_id"]
    assert party.answer(added.json()).status_code == 200


def test_join_errors(client):
    party = Party(client)
    asha = party.claim("Asha")
    check_error(party.join(person_id=asha["person_id"]), 409, "already picked")
    check_error(party.join(name=" ASHA "), 409, "already on the list")
    check_error(party.join(name="ravi"), 409, "already on the list")
    check_error(party.join(person_id="nobody"), 404, "that person")
    check_error(party.join(), 422, "either person_id or name")
    check_error(party.join(name="A", person_id="b"), 422, "either person_id or name")
    check_error(party.join(name="   "), 422, "name")



def test_joining_again_with_the_same_token_works(client):
    """The first reply can be lost on the way. Nobody else can use the name meanwhile."""
    party = Party(client)
    ravi = party.person("Ravi")["id"]
    for who in ({"person_id": ravi}, {"name": "Zoya"}):
        mine = who | {"edit_token": "a" * 43}
        first = party.join(**mine)
        again = party.join(**mine)
        assert first.status_code == again.status_code == 201
        assert first.json() == again.json()
        assert party.answer(again.json()).status_code == 200
        check_error(party.join(**who, edit_token="b" * 43), 409, "already")
    assert len(party.get()["people"]) == 3
    check_error(party.join(name="New", edit_token="short"), 422, "edit token")


def test_organiser_can_free_a_name(client):
    party = Party(client)
    asha = party.claim("Asha")
    party.answer(asha)
    assert party.patch(free_person="nobody").status_code == 404
    url, body = party.url, {"free_person": asha["person_id"]}
    wrong = client.patch(url, json=body, headers={"X-Organiser-Token": "wrong"})
    check_error(wrong, 403, "permission")
    freed = party.patch(**body).json()["people"][0]
    assert (freed["claimed"], freed["answer"]) == (False, "yes")
    assert party.answer(asha).status_code == 403
    assert party.answer(party.claim("Asha"), answer="no").status_code == 200


def test_event_is_full_at_forty(client):
    party = Party(client, names=[f"Guest {number}" for number in range(39)])
    assert party.join(name="Number forty").status_code == 201
    check_error(party.join(name="One too many"), 409, "full")
    party.claim("Guest 0")  # claiming an expected name still works


# Answers


def test_answer_is_saved(client):
    party = Party(client)
    asha = party.claim("Asha")
    ravi_id = party.person("Ravi")["id"]
    body = {"answer": "if", "needs_people": [ravi_id], "needs_total": 2, "diet": "veg"}
    body |= {"hunger": "large", "liked": ["dal"], "avoided": ["egg"]}
    response = party.answer(asha, **body)
    assert response.status_code == 200
    assert response.json() == party.get()
    person = party.person("Asha")
    assert {field: person[field] for field in body} == body
    assert person["status"] == "waiting"

    assert party.answer(party.claim("Ravi")).json()["headcount"] == 2


@pytest.mark.parametrize("answer", ["yes", "no"])
def test_conditions_are_dropped_unless_the_answer_is_if(client, answer):
    party = Party(client)
    asha = party.claim("Asha")
    needs = {"needs_people": [party.person("Ravi")["id"]], "needs_total": 5}
    assert party.answer(asha, answer=answer, **needs).status_code == 200
    person = party.person("Asha")
    assert (person["needs_people"], person["needs_total"]) == ([], 0)


def test_answer_errors(client):
    party = Party(client)
    asha = party.claim("Asha")
    me = asha["person_id"]
    check_error(party.answer(asha, answer="if"), 422, "Choose a person")
    check_error(party.answer(asha, answer="none"), 422, "answer")
    check_error(party.answer(asha, answer="if", needs_people=[me]), 422, "yourself")
    check_error(party.answer(asha, answer="if", needs_people=["nobody"]), 422, "not on the list")
    check_error(party.answer(asha, liked=["pizza"]), 422, "not on the menu")
    check_error(party.answer(asha, avoided=["pizza"]), 422, "not on the menu")
    check_error(party.answer(asha, food_note="x" * 301), 422, "food note")
    check_error(party.answer(asha | {"person_id": "nobody"}), 404, "that person")
    assert party.person("Asha")["answer"] == "none"


def test_locked_event_refuses_joins_and_answers(client):
    party = Party(client)
    asha = party.claim("Asha")
    assert party.patch(locked=True).json()["locked"] is True
    check_error(party.answer(asha), 409, "locked")
    check_error(party.join(name="New"), 409, "locked")
    check_error(party.join(person_id=party.person("Ravi")["id"]), 409, "locked")
    assert party.patch(locked=False).json()["locked"] is False
    assert party.answer(asha).status_code == 200


# Notes


def test_note_is_read_but_not_saved(client):
    party = Party(client)
    asha = party.claim("Asha")
    before = party.get()
    response = party.note(asha, "Very hungry, love dal, no egg")
    assert response.json() == {
        "hunger": "large",
        "liked": ["dal"],
        "avoided": ["egg"],
        "used_ai": False,
        "message": "Read without AI",
    }
    assert party.get() == before


def test_note_errors(client):
    party = Party(client)
    asha = party.claim("Asha")
    check_error(party.note(asha, "x" * 301), 422, "note")
    check_error(party.note(asha | {"person_id": "nobody"}, "hi"), 404, "that person")


def test_note_uses_the_saved_diet(client):
    party = Party(client)
    asha = party.claim("Asha")
    assert party.note(asha, "love egg").json()["liked"] == ["egg"]
    party.answer(asha, diet="veg")
    assert party.note(asha, "love egg").json()["liked"] == []


def test_note_uses_the_diet_on_the_form_before_it_is_saved(client):
    party = Party(client)
    asha = party.claim("Asha")
    response = client.post(
        f"{party.url}/people/{asha['person_id']}/note",
        json={"note": "love egg", "diet": "veg"},
        headers={"X-Edit-Token": asha["edit_token"]},
    )
    assert response.json()["liked"] == []


# Planning


def planned(client, **fields):
    party = Party(client, **fields)
    asha = party.claim("Asha")
    assert party.answer(asha, liked=["dal"]).status_code == 200
    assert party.order().status_code == 200
    return party, asha


def test_plan_is_private_until_confirmed(client):
    party, _ = planned(client)
    assert (party.get()["plan"], party.get()["plan_confirmed"]) == (None, False)
    plan = party.order().json()
    confirmed = party.patch(plan_confirmed=True)
    assert confirmed.status_code == 200
    assert confirmed.json() == party.get()
    event = party.get()
    assert (event["plan"], event["plan_confirmed"], event["locked"]) == (plan, True, True)


def test_planner_gets_only_people_who_are_in_and_dishes_on_the_menu(client, monkeypatch):
    party = Party(client)
    party.answer(party.claim("Asha"), liked=["dal", "egg"], avoided=["egg"])
    party.answer(party.claim("Ravi"), answer="no")
    assert party.patch(menu=[MENU[0]]).status_code == 200
    assert party.person("Asha")["liked"] == ["dal"]
    assert party.person("Asha")["avoided"] == []
    seen = []
    monkeypatch.setattr(main, "plan_order", lambda *args: seen.append(args) or simple_plan(*args))
    party.order()
    [(menu, guests, budget, tax, fee)] = seen
    assert [dish.id for dish in menu] == ["dal"]
    assert [(g.name, g.liked, g.avoided) for g in guests] == [("Asha", ["dal"], [])]
    assert (budget, tax, fee) == (1000, 5, 0)


def test_confirm_needs_a_plan_that_works(client):
    party = Party(client, budget_rupees=50)
    check_error(party.patch(plan_confirmed=True), 409, "Plan the order first")
    assert party.order().json()["status"] == "over_budget"
    check_error(party.patch(plan_confirmed=True), 409, "does not work")
    check_error(party.patch(plan_confirmed=False), 422)


@pytest.mark.parametrize(
    "change",
    [{"diet": "veg"}, {"hunger": "small"}, {"avoided": ["egg"]}, {"liked": ["egg"]}, {"answer": "no"}],
)
def test_confirm_fails_when_an_answer_changed(client, change):
    party, asha = planned(client)
    party.answer(asha, **({"liked": ["dal"]} | change))
    check_error(party.patch(plan_confirmed=True), 409, "Something changed")
    assert party.get()["locked"] is False
    party.order()
    assert party.patch(plan_confirmed=True).status_code == 200


def test_confirm_fails_when_someone_else_comes_in(client):
    party, _ = planned(client)
    party.answer(party.claim("Ravi"))
    check_error(party.patch(plan_confirmed=True), 409, "Something changed")


def test_changes_that_do_not_matter_to_the_order_keep_the_plan(client):
    party, asha = planned(client)
    party.answer(asha, liked=["dal"], food_note="See you there")
    party.answer(party.claim("Ravi"), answer="no")
    party.join(name="Late guest")
    assert party.patch(plan_confirmed=True, budget_rupees=1000).status_code == 200


@pytest.mark.parametrize(
    "change", [{"budget_rupees": 2000}, {"tax_percent": 6.5}, {"fee_rupees": 10}, {"menu": MENU[:1]}]
)
def test_settings_change_clears_the_plan(client, change):
    party, _ = planned(client)
    assert party.patch(plan_confirmed=True).status_code == 200
    event = party.patch(**change).json()
    assert (event["plan"], event["plan_confirmed"]) == (None, False)
    check_error(party.patch(plan_confirmed=True), 409, "Plan the order first")


def test_unlock_clears_the_plan(client):
    party, _ = planned(client)
    party.patch(plan_confirmed=True)
    check_error(party.order(), 409, "Unlock")
    event = party.patch(locked=False).json()
    assert (event["plan"], event["plan_confirmed"], event["locked"]) == (None, False, False)
    check_error(party.patch(plan_confirmed=True), 409)


def test_one_request_cannot_change_the_budget_and_confirm(client):
    party, _ = planned(client)
    check_error(party.patch(plan_confirmed=True, budget_rupees=2000), 409)
    assert party.get()["budget_rupees"] == 1000


def test_patch_bad_input(client):
    party = Party(client)
    check_error(party.patch(menu=[MENU[0], MENU[0]]), 422, "Each dish")
    check_error(party.patch(budget_rupees=-1), 422, "budget rupees")
    check_error(party.patch(title="New"), 422)


# Races


def test_answer_changed_while_planning(client, monkeypatch):
    """The plan is kept, but it was made from old answers, so it cannot be confirmed."""
    party, asha = planned(client)

    def slow_plan(*args):
        party.answer(asha, hunger="large")
        return simple_plan(*args)

    monkeypatch.setattr(main, "plan_order", slow_plan)
    assert party.order().status_code == 200
    check_error(party.patch(plan_confirmed=True), 409, "Something changed")


def interrupt_first_save(monkeypatch, action):
    """Run `action` just before the first save, as if someone else was a moment faster."""
    save = main.store.save
    waiting = [action]

    def save_late(*args):
        if waiting:
            waiting.pop()()
        return save(*args)

    monkeypatch.setattr(main.store, "save", save_late)


def test_someone_claims_the_name_first(client, monkeypatch):
    party = Party(client)
    asha_id = party.person("Asha")["id"]
    winner = []
    interrupt_first_save(monkeypatch, lambda: winner.append(party.claim("Asha")))
    check_error(party.join(person_id=asha_id), 409, "already picked")
    assert party.answer(winner[0]).status_code == 200


def test_event_is_locked_just_before_an_answer_is_saved(client, monkeypatch):
    party = Party(client)
    asha = party.claim("Asha")
    interrupt_first_save(monkeypatch, lambda: party.patch(locked=True))
    check_error(party.answer(asha), 409, "locked")
    assert party.person("Asha")["answer"] == "none"


def test_answer_changes_just_before_the_plan_is_confirmed(client, monkeypatch):
    party, asha = planned(client)
    interrupt_first_save(monkeypatch, lambda: party.answer(asha, hunger="large"))
    check_error(party.patch(plan_confirmed=True), 409, "Something changed")
    assert party.get()["plan_confirmed"] is False


def test_two_answers_at_once_are_both_kept(client, monkeypatch):
    party = Party(client)
    asha, ravi = party.claim("Asha"), party.claim("Ravi")
    interrupt_first_save(monkeypatch, lambda: party.answer(ravi))
    assert party.answer(asha).json()["headcount"] == 2


def test_endless_conflicts_give_a_plain_error(client, monkeypatch):
    party = Party(client)
    monkeypatch.setattr(main.store, "save", lambda *args: False)
    monkeypatch.setattr(main.time, "sleep", lambda seconds: None)
    check_error(party.join(name="New"), 503, "try again")


@pytest.fixture
def memory_client(stand_ins, monkeypatch):
    monkeypatch.setattr(main, "store", MemoryStore())
    # Far more threads than a real event has, so allow more tries than normal.
    monkeypatch.setattr(main, "SAVE_TRIES", 200)
    return TestClient(main.app)


def all_at_once(calls):
    start = threading.Barrier(len(calls))

    def run(call):
        start.wait()
        return call().status_code

    with ThreadPoolExecutor(len(calls)) as pool:
        return Counter(pool.map(run, calls))


def test_twenty_threads_claim_one_name(memory_client):
    party = Party(memory_client)
    asha_id = party.person("Asha")["id"]
    codes = all_at_once([lambda: party.join(person_id=asha_id)] * 20)
    assert codes == {201: 1, 409: 19}


def test_twenty_threads_add_the_same_name(memory_client):
    party = Party(memory_client)
    assert all_at_once([lambda: party.join(name="Zoya")] * 20) == {201: 1, 409: 19}


def test_threads_cannot_pass_the_forty_person_limit(memory_client):
    party = Party(memory_client, names=[f"Guest {number}" for number in range(35)])
    calls = [lambda number=number: party.join(name=f"New {number}") for number in range(15)]
    assert all_at_once(calls) == {201: 5, 409: 10}
    assert len(party.get()["people"]) == 40


# Errors, logs, size and browser access


def test_crash_gives_a_plain_error_and_a_safe_log(client, monkeypatch, caplog):
    party = Party(client)

    def crash(people):
        raise RuntimeError(f"bad value {people[0].name}")

    monkeypatch.setattr(main, "resolve", crash)
    with caplog.at_level(logging.DEBUG, "whoscoming"):
        response = client.get(party.url, headers={"Origin": ORIGIN})
    check_error(response, 500, "Something went wrong")
    assert response.headers["access-control-allow-origin"] == ORIGIN
    ours = "\n".join(r.getMessage() for r in caplog.records if r.name == "whoscoming")
    assert "unexpected RuntimeError" in ours and "in crash" in ours
    assert "Asha" not in ours


def test_logs_have_no_personal_data(client, caplog):
    with caplog.at_level(logging.INFO):
        party = Party(client)
        asha = party.claim("Asha")
        party.answer(asha, food_note=NOTE)
        party.note(asha, NOTE)
        party.answer(asha, answer="if")
    ours = "\n".join(r.getMessage() for r in caplog.records if r.name == "whoscoming")
    assert "PUT /events/{event_id}/people/{person_id} 200" in ours
    assert "PUT /events/{event_id}/people/{person_id} 422" in ours
    secrets = ("Asha", "secret-note", party.token, asha["edit_token"], asha["person_id"])
    assert not [secret for secret in (*secrets, party.get()["id"]) if secret in ours]


def test_large_bodies_are_refused(client):
    headers = {"Origin": ORIGIN}
    big = b"x" * (main.MAX_BODY + 1)
    response = client.post("/events", content=big, headers=headers)
    check_error(response, 413, "too large")
    assert response.headers["access-control-allow-origin"] == ORIGIN
    parts = (b"x" * 1000 for _ in range(100))  # sent in pieces, with no length header
    check_error(client.post("/events", content=parts), 413)
    exact = json.dumps(GOOD).encode().ljust(main.MAX_BODY)
    assert client.post("/events", content=exact, headers=JSON).status_code == 201


def test_browser_access_is_only_for_the_website(client):
    def preflight(origin, method="PUT", headers="content-type,x-edit-token,x-organiser-token"):
        asked = {"Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers}
        return client.options("/events/a", headers={"Origin": origin} | asked)

    for method in ("GET", "POST", "PUT", "PATCH"):
        assert preflight(ORIGIN, method).status_code == 200
    assert preflight(ORIGIN, "DELETE").status_code == 400
    assert "access-control-allow-origin" not in preflight("https://other.example").headers
    for url, code in (("/health", 200), ("/events/nope", 404)):
        response = client.get(url, headers={"Origin": ORIGIN})
        assert response.status_code == code
        assert response.headers["access-control-allow-origin"] == ORIGIN
        other = client.get(url, headers={"Origin": "https://other.example"})
        assert "access-control-allow-origin" not in other.headers


def test_lambda_handler(client):
    event = {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": "/events",
        "rawQueryString": "",
        "headers": {"content-type": "application/json", "host": "example.com"},
        "requestContext": {
            "http": {"method": "POST", "path": "/events", "sourceIp": "1.2.3.4", "protocol": "HTTP/1.1"},
            "stage": "$default",
        },
        "body": json.dumps(GOOD),
        "isBase64Encoded": False,
    }
    response = main.handler(event, None)
    assert response["statusCode"] == 201
    assert set(json.loads(response["body"])) == {"event_id", "organiser_token"}
