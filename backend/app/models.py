"""Shared data shapes. docs/CONTRACT.md explains how the calls use them."""

import unicodedata
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

MAX_PEOPLE = 40
MAX_DISHES = 40
MAX_NOTE = 300

Answer = Literal["yes", "no", "if", "none"]
Diet = Literal["nonveg", "veg", "jain"]
Hunger = Literal["small", "normal", "large"]
Status = Literal["in", "waiting", "out", "no_reply"]

# Letters that show as nothing, on top of the invisible ones Unicode puts in class Cf.
BLANK_LETTERS = "\u115f\u1160\u2800\ufe0e\ufe0f"


def name_key(name: str) -> str:
    """Names with the same key look the same: only capitals, spaces or hidden characters differ.

    Only for comparing. The name itself keeps its joiners, which Indian scripts and emoji need.
    """
    words = unicodedata.normalize("NFKC", name).split()
    seen = [
        "".join(c for c in w if unicodedata.category(c) != "Cf" and c not in BLANK_LETTERS)
        for w in words
    ]
    return " ".join(w for w in seen if w).casefold()


def visible(name: str) -> str:
    if not name_key(name):
        raise ValueError("Please type a name that people can see")
    return name


Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=40),
    AfterValidator(visible),
]
Tax = Annotated[float, Field(ge=0, le=50), AfterValidator(lambda tax: round(tax, 3))]
# Made by the guest's browser. At least 43 characters, which is 256 random bits.
NewToken = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43,64}$")]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_NOTE)]
Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")]
DishIds = Annotated[list[Id], Field(max_length=MAX_DISHES)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


# Stored records


class Dish(Strict):
    id: Id
    name: Name
    price_rupees: int = Field(ge=0, le=100_000)
    portions_quarters: int = Field(ge=1, le=80)
    diet: Diet  # the strictest diet that can eat it


class Person(Strict):
    id: Id
    name: Name
    edit_token_hash: str | None = None  # None means nobody has claimed this name
    answer: Answer = "none"
    needs_people: list[Id] = []
    needs_total: int = 0  # 0 means no minimum
    diet: Diet = "nonveg"
    hunger: Hunger = "normal"
    liked: list[Id] = []
    avoided: list[Id] = []
    food_note: str = ""


class OrderLine(Strict):
    dish_id: Id
    name: str
    count: int
    cost_paise: int


class Portion(Strict):
    dish_id: Id
    quarters: int


class Share(Strict):
    person_id: Id
    name: str
    portions: list[Portion]
    total_quarters: int
    liked_share: float | None  # None when the person has no usable liked dish


class OrderPlan(Strict):
    status: Literal["ok", "over_budget", "no_dish", "timeout", "nobody"]
    reason: str  # one plain sentence for the screen
    lines: list[OrderLine] = []
    shares: list[Share] = []
    leftovers: list[Portion] = []
    leftover_quarters: int = 0
    subtotal_paise: int = 0
    tax_paise: int = 0
    fee_paise: int = 0
    total_paise: int = 0
    lowest_liked_share: float | None = None
    minimum_paise: int | None = None  # set when over_budget
    people_without_dish: list[Id] = []  # set when no_dish


class Event(Strict):
    id: Id
    title: str
    host_name: str
    host_is_treating: bool
    when: str
    place: str
    note: str
    budget_rupees: int
    tax_percent: float
    fee_rupees: int
    menu: list[Dish]
    locked: bool = False
    is_sample: bool = False
    organiser_token_hash: str
    plan: OrderPlan | None = None
    plan_confirmed: bool = False


# Requests


def unique_names(names: list[str]) -> list[str]:
    if len({name_key(name) for name in names}) < len(names):
        raise ValueError("Each name can only be on the list once")
    return names


def unique_dishes(menu: list[Dish]) -> list[Dish]:
    if len({dish.id for dish in menu}) < len(menu):
        raise ValueError("Each dish on the menu needs its own id")
    return menu


Names = Annotated[list[Name], Field(max_length=MAX_PEOPLE), AfterValidator(unique_names)]
Menu = Annotated[list[Dish], Field(max_length=MAX_DISHES), AfterValidator(unique_dishes)]


class EventIn(Strict):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    host_name: Name
    host_is_treating: bool = False
    when: ShortText = ""  # value of a datetime-local input, such as 2026-12-19T13:00
    place: ShortText = ""
    note: Note = ""
    names: Names = []
    budget_rupees: int = Field(ge=0, le=1_000_000)
    tax_percent: Tax = 5
    fee_rupees: int = Field(default=0, ge=0, le=100_000)
    menu: Menu = []
    share_menu: bool = True  # False when the menu is the built-in sample, so invented dishes are never shared


class EventPatch(Strict):
    """Every field is optional. Only the fields sent are changed."""

    budget_rupees: int | None = Field(default=None, ge=0, le=1_000_000)
    tax_percent: Tax | None = None
    fee_rupees: int | None = Field(default=None, ge=0, le=100_000)
    menu: Menu | None = None
    locked: bool | None = None
    plan_confirmed: Literal[True] | None = None
    free_person: Id | None = None  # lets someone pick this name again, for a guest who lost access


class PersonJoin(Strict):
    """Claim an expected name by id, or add a new name. Exactly one.

    The browser makes the edit token and keeps it before sending. If the reply is lost, it
    sends the same token again and gets the same answer, instead of "already picked".
    """

    person_id: Id | None = None
    name: Name | None = None
    edit_token: NewToken | None = None

    @model_validator(mode="after")
    def exactly_one(self):
        if (self.person_id is None) == (self.name is None):
            raise ValueError("Send either person_id or name")
        return self


class AnswerIn(Strict):
    answer: Literal["yes", "no", "if"]
    needs_people: list[Id] = Field(default=[], max_length=MAX_PEOPLE)
    needs_total: int = Field(default=0, ge=0, le=MAX_PEOPLE)
    diet: Diet = "nonveg"
    hunger: Hunger = "normal"
    liked: DishIds = []
    avoided: DishIds = []
    food_note: Note = ""

    @model_validator(mode="after")
    def if_needs_a_condition(self):
        if self.answer == "if" and not self.needs_people and not self.needs_total:
            raise ValueError("Choose a person or a minimum number")
        return self


class NoteIn(Strict):
    note: Note
    diet: Diet | None = None  # the diet on the form, which may not be saved yet


# Responses


class Created(Strict):
    event_id: Id
    organiser_token: str


class DemoCreated(Created):
    unlock_person_id: Id  # the "no reply" person whose yes starts the chain


class Joined(Strict):
    person_id: Id
    edit_token: str


class NoteReading(Strict):
    """What was understood. Nothing is saved until the guest sends their answer."""

    hunger: Hunger | None = None
    liked: list[Id] = []
    avoided: list[Id] = []
    used_ai: bool
    message: str  # "Read by AI" or "Read without AI"


class PersonView(Strict):
    id: Id
    name: str
    claimed: bool
    answer: Answer
    needs_people: list[Id]
    needs_total: int
    diet: Diet
    hunger: Hunger
    liked: list[Id]
    avoided: list[Id]
    status: Status
    reason: str


class EventView(Strict):
    id: Id
    title: str
    host_name: str
    host_is_treating: bool
    when: str
    place: str
    note: str
    budget_rupees: int
    tax_percent: float
    fee_rupees: int
    menu: list[Dish]
    locked: bool
    is_sample: bool
    headcount: int
    people: list[PersonView]
    plan: OrderPlan | None  # only present once the organiser confirms it
    plan_confirmed: bool


class PlaceSearch(Strict):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=80)]


class PlaceFound(Strict):
    name: str
    address: str
    place: str  # what goes in the event's place box


class PlacesFound(Strict):
    places: list[PlaceFound]


# Restaurant menus, shared between organisers. See app/menus.py.


class MenuDish(Strict):
    name: Name
    price_rupees: int = Field(ge=0, le=100_000)
    diet: Diet | None = None  # None when the page did not say, so the organiser must choose
    portions_quarters: int = Field(default=4, ge=1, le=80)


class MenuFound(Strict):
    place: str
    dishes: list[MenuDish]
    source: Literal["link", "photo", "organiser"]  # read by Gemini from a menu page or photo, or confirmed by an organiser
    saved_on: str  # date, such as 2026-12-19
    url: str = ""


class MenuRead(Strict):
    place: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=80)]
    url: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^https://[^\s]{4,490}$")]


class MenuPhoto(Strict):
    place: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=80)]
    # A JPEG made smaller by the browser, in base64. 4 million characters is about 3 MB.
    image: Annotated[str, StringConstraints(min_length=100, max_length=4_000_000, pattern=r"^[A-Za-z0-9+/=]+$")]
