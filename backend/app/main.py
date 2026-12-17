"""The API. Owner: Agent C. Typed stubs for now. See docs/CONTRACT.md."""

from typing import Annotated

from fastapi import FastAPI, Header, HTTPException

from .models import (
    AnswerIn,
    Created,
    DemoCreated,
    EventIn,
    EventPatch,
    EventView,
    Joined,
    NoteIn,
    NoteReading,
    OrderPlan,
    PersonJoin,
)

app = FastAPI(title="Who's Coming?")

OrganiserToken = Annotated[str, Header(alias="X-Organiser-Token")]
EditToken = Annotated[str, Header(alias="X-Edit-Token")]


def todo():
    raise HTTPException(501, "Not built yet")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/events", status_code=201)
def create_event(body: EventIn) -> Created:
    todo()


@app.get("/events/{event_id}")
def get_event(event_id: str) -> EventView:
    todo()


@app.patch("/events/{event_id}")
def patch_event(event_id: str, body: EventPatch, token: OrganiserToken) -> EventView:
    todo()


@app.post("/events/{event_id}/people", status_code=201)
def join(event_id: str, body: PersonJoin) -> Joined:
    todo()


@app.put("/events/{event_id}/people/{person_id}")
def save_answer(event_id: str, person_id: str, body: AnswerIn, token: EditToken) -> EventView:
    todo()


@app.post("/events/{event_id}/people/{person_id}/note")
def read_note(event_id: str, person_id: str, body: NoteIn, token: EditToken) -> NoteReading:
    todo()


@app.post("/events/{event_id}/order")
def order(event_id: str, token: OrganiserToken) -> OrderPlan:
    todo()


@app.post("/demo", status_code=201)
def demo() -> DemoCreated:
    todo()
