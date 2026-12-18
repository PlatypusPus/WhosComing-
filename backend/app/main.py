"""The API. Owner: Agent C. See docs/CONTRACT.md."""

import hashlib
import hmac
import json
import logging
import os
import random
import secrets
import time
import traceback
from collections.abc import Callable
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import demo as sample
from . import menus, notes, places
from .models import (
    MAX_PEOPLE,
    AnswerIn,
    Created,
    DemoCreated,
    Event,
    EventIn,
    EventPatch,
    EventView,
    Joined,
    MenuDish,
    MenuFound,
    MenuPhoto,
    MenuRead,
    NoteIn,
    NoteReading,
    OrderPlan,
    Person,
    PersonJoin,
    PersonView,
    PlaceSearch,
    PlacesFound,
    name_key,
)
from .order import plan_order
from .resolver import resolve
from .store import Snapshot, make_store

MAX_BODY = 64 * 1024
SAVE_TRIES = 10
SEARCHES_A_DAY = 100  # for everyone together. 100 cost 0.40 US dollars.
MENU_READS_A_DAY = 30  # Gemini reads for everyone together. Each is one short call to a small model.

log = logging.getLogger("whoscoming")
log.setLevel(logging.INFO)
logging.getLogger("mangum").setLevel(logging.WARNING)  # it logs full addresses

app = FastAPI(title="Who's Coming?")
store = make_store()

# Both have a default in the calls below, so a missing token is a 403 and not a 422.
OrganiserToken = Annotated[str, Header(alias="X-Organiser-Token")]
EditToken = Annotated[str, Header(alias="X-Edit-Token")]


# Errors, logs and request size


class Guard:
    """Wraps every call. Stops large requests, hides crashes, and logs one line."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        started = time.perf_counter()
        status = 500

        async def send_and_note_status(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        async def fail(code: int, detail: str):
            await JSONResponse({"detail": detail}, code)(scope, receive, send_and_note_status)

        try:
            body = await read_body(receive)
            if body is None:
                await fail(413, "That request is too large")
            else:
                unread = [{"type": "http.request", "body": body, "more_body": False}]

                async def receive_again():
                    return unread.pop() if unread else await receive()

                await self.app(scope, receive_again, send_and_note_status)
        except Exception as error:
            # The stack has file names and code. The message is left out, as it can hold values.
            stack = "".join(traceback.format_tb(error.__traceback__))
            log.error("unexpected %s\n%s", type(error).__name__, stack)
            await fail(500, "Something went wrong. Please try again.")
        finally:
            # The route is the pattern with {event_id} in it, not the real address.
            route = getattr(scope.get("route"), "path", "unknown")
            took = (time.perf_counter() - started) * 1000
            log.info("%s %s %d %.0f ms", scope["method"], route, status, took)


async def read_body(receive) -> bytes | None:
    """The whole body, or None as soon as it is over the limit."""
    body, more = b"", True
    while more:
        message = await receive()
        body += message.get("body", b"")
        more = message.get("more_body", False)
        if len(body) > MAX_BODY:
            return None
    return body


app.add_middleware(Guard)
# Added last, so it is outermost and every error also gets these headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("ALLOWED_ORIGIN", "http://localhost:5173")],
    allow_methods=["GET", "POST", "PUT", "PATCH"],
    allow_headers=["Content-Type", "X-Organiser-Token", "X-Edit-Token"],
)


@app.exception_handler(RequestValidationError)
def bad_input(request, error: RequestValidationError):
    first = error.errors()[0]
    if first["type"] == "json_invalid":
        detail = "The request is not valid JSON"
    elif first["type"] == "extra_forbidden":
        detail = "The request has a field we do not know"
    elif first["type"] == "value_error":
        detail = str(first["ctx"]["error"])  # our own sentences from models.py
    else:
        names = [part.replace("_", " ") for part in first["loc"][1:] if isinstance(part, str)]
        detail = f"Please check {' '.join(names) or 'the request'}: {first['msg'].lower()}"
    return JSONResponse({"detail": detail}, 422)


@app.exception_handler(StarletteHTTPException)
def known_error(request, error: StarletteHTTPException):
    if error.status_code == 400:  # FastAPI could not read the body at all
        return JSONResponse({"detail": "The request could not be read"}, 422)
    return JSONResponse({"detail": error.detail}, error.status_code, error.headers)


# Tokens


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)  # 256 random bits


def check_token(token: str, saved_hash: str | None) -> None:
    if not saved_hash or not hmac.compare_digest(hash_token(token), saved_hash):
        raise HTTPException(403, "You do not have permission to change this")


# Loading and saving


def load(event_id: str) -> Snapshot:
    snapshot = store.load(event_id) if len(event_id) <= 40 else None
    if snapshot is None:
        raise HTTPException(404, "We could not find that event")
    return snapshot


def find_person(snapshot: Snapshot, person_id: str) -> Person:
    if person_id not in snapshot.people:
        raise HTTPException(404, "We could not find that person")
    return snapshot.people[person_id]


def update(event_id: str, change: Callable[[Snapshot], Person | None]) -> Snapshot:
    """Load, change, save. Starts again from fresh data if someone else saved first.

    `change` edits the snapshot and returns the person it changed, if any.
    """
    for attempt in range(SAVE_TRIES):
        snapshot = load(event_id)
        person = change(snapshot)
        if store.save(snapshot, person):
            return snapshot
        time.sleep(random.uniform(0, min(0.5, 0.02 * 2**attempt)))
    raise HTTPException(503, "Many people are saving right now. Please try again.")


def must_be_unlocked(event: Event) -> None:
    if event.locked:
        raise HTTPException(409, "This event is locked, so answers cannot change")


# Plans


def on_menu(person: Person, event: Event) -> Person:
    """A copy without dishes that have left the menu."""
    ids = {dish.id for dish in event.menu}
    liked = [dish_id for dish_id in person.liked if dish_id in ids]
    avoided = [dish_id for dish_id in person.avoided if dish_id in ids]
    return person.model_copy(update={"liked": liked, "avoided": avoided})


def people_who_are_in(snapshot: Snapshot) -> list[Person]:
    result = resolve(list(snapshot.people.values()))
    return [
        on_menu(person, snapshot.event)
        for person in snapshot.people.values()
        if result[person.id].status == "in"
    ]


def fingerprint(event: Event, guests: list[Person]) -> str:
    """Changes whenever anything the planner looks at changes."""
    inputs = [
        [dish.model_dump() for dish in event.menu],
        [event.budget_rupees, event.tax_percent, event.fee_rupees],
        sorted([p.id, p.diet, p.hunger, sorted(p.liked), sorted(p.avoided)] for p in guests),
    ]
    return hashlib.sha256(json.dumps(inputs).encode()).hexdigest()


def clear_plan(snapshot: Snapshot) -> None:
    snapshot.event.plan = None
    snapshot.event.plan_confirmed = False
    snapshot.plan_inputs = None


def confirm_plan(snapshot: Snapshot) -> None:
    event = snapshot.event
    if event.plan is None:
        raise HTTPException(409, "Plan the order first, then confirm it")
    if snapshot.plan_inputs != fingerprint(event, people_who_are_in(snapshot)):
        raise HTTPException(409, "Something changed since this plan was made. Plan again.")
    if event.plan.status != "ok":
        raise HTTPException(409, "This plan does not work yet, so it cannot be confirmed")
    event.plan_confirmed = True
    event.locked = True


def must_not_be_confirmed(event: Event) -> None:
    if event.plan_confirmed:
        raise HTTPException(409, "The plan is confirmed. Unlock the event to plan again.")


# What everyone can see


def view(snapshot: Snapshot) -> EventView:
    """The public view. Secret fields are left out by name, and EventView refuses extras."""
    event = snapshot.event
    result = resolve(list(snapshot.people.values()))
    people = [
        PersonView(
            **on_menu(person, event).model_dump(exclude={"edit_token_hash", "food_note"}),
            claimed=person.edit_token_hash is not None,
            status=result[person.id].status,
            reason=result[person.id].reason,
        )
        for person in snapshot.people.values()
    ]
    return EventView(
        **event.model_dump(exclude={"organiser_token_hash", "plan"}),
        headcount=sum(person.status == "in" for person in people),
        people=people,
        plan=event.plan if event.plan_confirmed else None,
    )


# Calls


def new_person(name: str) -> Person:
    return Person(id=secrets.token_urlsafe(16), name=" ".join(name.split()))


def new_event(body: EventIn, organiser_token: str, is_sample: bool = False) -> Snapshot:
    event = Event(
        **body.model_dump(exclude={"names", "share_menu"}),
        id=secrets.token_urlsafe(16),  # 128 random bits
        organiser_token_hash=hash_token(organiser_token),
        is_sample=is_sample,
    )
    people = [new_person(name) for name in body.names]
    return Snapshot(event, {person.id: person for person in people})


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/events", status_code=201)
def create_event(body: EventIn) -> Created:
    token = new_token()
    snapshot = new_event(body, token)
    store.create(snapshot)
    try:  # sharing the menu is extra, so it never stops the event being made
        if body.share_menu:
            menus.save_confirmed(body.place, [MenuDish(**d.model_dump(exclude={"id"})) for d in body.menu])
    except Exception as error:
        log.warning("menu not shared: %s", type(error).__name__)
    return Created(event_id=snapshot.event.id, organiser_token=token)


@app.get("/events/{event_id}")
def get_event(event_id: str) -> EventView:
    return view(load(event_id))


@app.patch("/events/{event_id}")
def patch_event(event_id: str, body: EventPatch, token: OrganiserToken = "") -> EventView:
    def change(snapshot: Snapshot) -> Person | None:
        event = snapshot.event
        check_token(token, event.organiser_token_hash)
        for field in ("budget_rupees", "tax_percent", "fee_rupees", "menu"):
            value = getattr(body, field)
            if value is not None and value != getattr(event, field):
                setattr(event, field, value)
                clear_plan(snapshot)
        if body.locked is not None:
            if event.locked and not body.locked:
                clear_plan(snapshot)
            event.locked = body.locked
        if body.plan_confirmed:
            confirm_plan(snapshot)
        if body.free_person is None:
            return None
        person = find_person(snapshot, body.free_person)
        person.edit_token_hash = None  # the answer stays, so nobody else is affected
        return person

    return view(update(event_id, change))


@app.post("/events/{event_id}/people", status_code=201)
def join(event_id: str, body: PersonJoin) -> Joined:
    token = body.edit_token or new_token()
    person = None

    def change(snapshot: Snapshot) -> Person:
        nonlocal person
        person = claim_or_add(snapshot, body, hash_token(token))
        return person

    update(event_id, change)
    return Joined(person_id=person.id, edit_token=token)


def claim_or_add(snapshot: Snapshot, body: PersonJoin, token_hash: str) -> Person:
    if body.name:
        key = name_key(body.name)
        person = next((p for p in snapshot.people.values() if name_key(p.name) == key), None)
    else:
        person = find_person(snapshot, body.person_id)

    saved_hash = person.edit_token_hash if person else None
    if saved_hash and hmac.compare_digest(saved_hash, token_hash):
        return person  # the same browser is trying again, because it never got our reply

    must_be_unlocked(snapshot.event)
    if body.name and person:
        raise HTTPException(409, "That name is already on the list")
    if saved_hash:
        raise HTTPException(409, "Someone has already picked that name")
    if person is None:
        if len(snapshot.people) >= MAX_PEOPLE:
            raise HTTPException(409, f"This event is full. The limit is {MAX_PEOPLE} people.")
        person = new_person(body.name)
    person.edit_token_hash = token_hash
    return person


@app.put("/events/{event_id}/people/{person_id}")
def save_answer(event_id: str, person_id: str, body: AnswerIn, token: EditToken = "") -> EventView:
    def change(snapshot: Snapshot) -> Person:
        person = find_person(snapshot, person_id)
        check_token(token, person.edit_token_hash)
        must_be_unlocked(snapshot.event)
        check_ids(body, person_id, snapshot)
        for field, value in body.model_dump().items():
            setattr(person, field, value)
        if body.answer != "if":
            person.needs_people, person.needs_total = [], 0
        return person

    return view(update(event_id, change))


def check_ids(body: AnswerIn, person_id: str, snapshot: Snapshot) -> None:
    if person_id in body.needs_people:
        raise HTTPException(422, "You cannot wait for yourself")
    if not set(body.needs_people) <= set(snapshot.people):
        raise HTTPException(422, "One of the people you chose is not on the list")
    if not {*body.liked, *body.avoided} <= {dish.id for dish in snapshot.event.menu}:
        raise HTTPException(422, "One of the dishes you chose is not on the menu")


@app.post("/events/{event_id}/people/{person_id}/note")
def read_note(event_id: str, person_id: str, body: NoteIn, token: EditToken = "") -> NoteReading:
    snapshot = load(event_id)
    person = find_person(snapshot, person_id)
    check_token(token, person.edit_token_hash)
    return notes.read_note(body.note, snapshot.event.menu, body.diet or person.diet)


@app.post("/events/{event_id}/order")
def order(event_id: str, token: OrganiserToken = "") -> OrderPlan:
    snapshot = load(event_id)
    event = snapshot.event
    check_token(token, event.organiser_token_hash)
    must_not_be_confirmed(event)
    guests = people_who_are_in(snapshot)
    inputs = fingerprint(event, guests)
    plan = plan_order(event.menu, guests, event.budget_rupees, event.tax_percent, event.fee_rupees)

    # If something changed while we were planning, the fingerprint makes confirming fail.
    def change(latest: Snapshot) -> None:
        must_not_be_confirmed(latest.event)
        latest.event.plan = plan
        latest.plan_inputs = inputs

    update(event_id, change)
    return plan


@app.post("/places")
def find_places(body: PlaceSearch) -> PlacesFound:
    try:
        return PlacesFound(
            places=places.find_places(body.query, lambda: store.take_search(SEARCHES_A_DAY))
        )
    except places.SearchLimit:
        raise HTTPException(
            429, "Restaurant search has reached its limit for today. Please type the place."
        ) from None
    except Exception as error:  # the search is extra, so it never shows as a crash
        log.warning("place search failed: %s", type(error).__name__)
        raise HTTPException(
            503, "Restaurant search is not working right now. Please type the place."
        ) from None


@app.get("/menus")
def get_menu(place: str = "") -> MenuFound:
    found = menus.get(place) if 3 <= len(place) <= 80 else None
    if not found:
        raise HTTPException(404, "No menu is saved for this restaurant yet.")
    return found


@app.post("/menus")
def read_menu(body: MenuRead) -> MenuFound:
    if not store.take_search(MENU_READS_A_DAY, kind="MENUREADS"):
        raise HTTPException(429, "Menu reading has reached its limit for today. Please paste the menu.")
    try:
        return menus.read(body.place, body.url)
    except menus.Refused as error:
        raise HTTPException(422, str(error)) from None
    except menus.NothingFound:
        raise HTTPException(422, "No dishes with prices were found on that page. Please paste the menu.") from None
    except menus.NotSetUp:
        raise HTTPException(503, "Reading a menu from a link is not set up. Please paste the menu.") from None
    except Exception as error:  # extra, so it never shows as a crash
        log.warning("menu read failed: %s", type(error).__name__)
        raise HTTPException(503, "The menu could not be read right now. Please paste the menu.") from None


@app.post("/menus/photo")
def read_menu_photo(body: MenuPhoto) -> MenuFound:
    if not store.take_search(MENU_READS_A_DAY, kind="MENUREADS"):
        raise HTTPException(429, "Menu reading has reached its limit for today. Please type the menu.")
    try:
        return menus.read_photo(body.place, body.image)
    except menus.NothingFound:
        raise HTTPException(422, "No dishes with prices could be read in that photo. Try a closer, straighter photo.") from None
    except menus.NotSetUp:
        raise HTTPException(503, "Reading a menu photo is not set up. Please type the menu.") from None
    except Exception as error:  # extra, so it never shows as a crash
        log.warning("menu photo failed: %s", type(error).__name__)
        raise HTTPException(503, "The photo could not be read right now. Please type the menu.") from None


@app.post("/demo", status_code=201)
def demo() -> DemoCreated:
    token = new_token()
    snapshot = new_event(sample.sample_event(), token, is_sample=True)
    by_name = {person.name: person for person in snapshot.people.values()}
    for name, answer in sample.ANSWERS.items():
        person = by_name[name]
        for field, value in answer.items():
            setattr(person, field, value)
        person.needs_people = [by_name[other].id for other in person.needs_people]
        person.edit_token_hash = hash_token(new_token())  # claimed, but nobody has the token
    store.create(snapshot)
    return DemoCreated(
        event_id=snapshot.event.id,
        organiser_token=token,
        unlock_person_id=by_name[sample.UNLOCK].id,
    )


handler = Mangum(app, lifespan="off")
