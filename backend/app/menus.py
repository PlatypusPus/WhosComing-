"""Restaurant menus: read from a menu page by Gemini, and shared between organisers.

Gemini only turns a page the organiser points to into dishes; the organiser checks
them before anything is planned. It uses Gemini's URL context tool, not Google Search
grounding, because Google's terms forbid caching or changing grounded search results.
Only the menu address and its page, or a photo of a menu, are sent, never anything about events or guests.

Menus are kept for 90 days in their own DynamoDB table, with a copy in this Lambda's
memory, so the next organiser who picks the same restaurant gets it at once.
"""

import json
import logging
import os
import re
import threading
import time
import urllib.request
from datetime import date
from functools import lru_cache

from pydantic import TypeAdapter, ValidationError

from .models import MenuDish, MenuFound

log = logging.getLogger(__name__)
KEEP_SECONDS = 90 * 24 * 60 * 60
MAX_DISHES = 40
# Both forbid automated reading of their sites in their terms.
REFUSED = re.compile(r"^https://([^/]+\.)?(zomato|swiggy)\.[a-z.]+(/|$)", re.I)
GEMINI = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"  # from Google's own REST examples, read on 19 December 2026


class NotSetUp(Exception):
    """No Gemini key is stored, so reading from a link is off."""


class Refused(Exception):
    """A site whose terms forbid apps from reading it."""


class NothingFound(Exception):
    """The page had no dishes with prices."""


def key_of(place: str) -> str:
    """The restaurant's name and city, so every branch in a city shares one menu.

    A place picked from the search reads "Name, street, area, City". A typed place keeps all its words.
    ponytail: branches of one chain in one city share a menu, even if one charges a little more.
    """
    parts = [p for p in (re.sub(r"[^a-z0-9()]+", " ", part.lower()).strip() for part in place.split(",")) if p]
    words = [parts[0], parts[-1]] if len(parts) > 2 else parts
    return " ".join(dict.fromkeys(words))[:80]


# The cache: this Lambda's memory first, then DynamoDB

_memory: dict[str, tuple[float, MenuFound]] = {}
_lock = threading.Lock()
MEMORY_SECONDS = 10 * 60  # ponytail: a copy can be 10 minutes behind another Lambda's write


@lru_cache
def table():
    name = os.environ.get("MENUS_TABLE")
    if not name:
        return None  # local use and tests: memory only
    import boto3

    return boto3.resource("dynamodb").Table(name)


def get(place: str) -> MenuFound | None:
    key = key_of(place)
    with _lock:
        held = _memory.get(key)
    if held and held[0] > time.time():
        return held[1]
    found = None
    if table() is not None:
        item = table().get_item(Key={"place": key}).get("Item")
        if item and int(item["expires_at"]) > time.time():
            found = MenuFound.model_validate_json(item["menu"])
    if found:
        with _lock:
            _memory[key] = (time.time() + MEMORY_SECONDS, found)
    return found


def put(menu: MenuFound) -> None:
    key = key_of(menu.place)
    with _lock:
        _memory[key] = (time.time() + MEMORY_SECONDS, menu)
    if table() is not None:
        table().put_item(
            Item={"place": key, "menu": menu.model_dump_json(), "expires_at": int(time.time()) + KEEP_SECONDS}
        )


def save_confirmed(place: str, dishes: list[MenuDish]) -> None:
    """An organiser made an event with this menu, so it is the newest known menu here."""
    if key_of(place) and dishes:
        put(MenuFound(place=place, dishes=dishes, source="organiser", saved_on=date.today().isoformat()))


# Reading a menu page with Gemini

PROMPT = """Read the restaurant menu {where} and list its dishes with prices in Indian rupees.
Reply with JSON only, no other text: a list of objects with keys
"name" (up to 40 characters, without diet labels such as "(veg)"), "price_rupees" (a whole number), and
"diet" ("veg", "nonveg", "jain" or null when the page does not say).
List only dishes whose price is printed on the page. Never guess a price.
List at most 40 dishes, starting with main dishes. If there is no menu, reply []."""

DISHES = TypeAdapter(list[dict])


def read(place: str, url: str) -> MenuFound:
    if REFUSED.match(url):
        raise Refused("Zomato and Swiggy do not allow their pages to be read by apps. Use the restaurant's own menu page.")
    text = ask_gemini(PROMPT.format(where=f"at {url}"), tools=[{"type": "url_context"}])
    dishes = parse(text)
    if not dishes:
        raise NothingFound
    menu = MenuFound(place=place, dishes=dishes, source="link", saved_on=date.today().isoformat(), url=url)
    put(menu)
    return menu


def read_photo(place: str, image: str) -> MenuFound:
    """A photo of a menu, or a screenshot of one. Pages photographed one after another on one day are joined."""
    text = ask_gemini([
        {"type": "text", "text": PROMPT.format(where="in this photo")},
        {"type": "image", "data": image, "mime_type": "image/jpeg"},
    ])  # fmt: skip
    dishes = parse(text)
    if not dishes:
        raise NothingFound
    today = date.today().isoformat()
    kept = get(place)
    if kept and kept.source == "photo" and kept.saved_on == today:
        new = {d.name.lower() for d in dishes}
        dishes = ([d for d in kept.dishes if d.name.lower() not in new] + dishes)[-MAX_DISHES:]
    menu = MenuFound(place=place, dishes=dishes, source="photo", saved_on=today)
    put(menu)
    return menu


def parse(text: str) -> list[MenuDish]:
    """Keeps every dish that passes the same checks as a typed one, and drops the rest."""
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end < start:
        return []
    try:
        rows = DISHES.validate_json(text[start : end + 1])
    except ValidationError:
        return []
    dishes, seen = [], set()
    for row in rows:
        try:
            dish = MenuDish(
                name=str(row.get("name", ""))[:40],
                price_rupees=int(row.get("price_rupees")),
                diet=row.get("diet") if row.get("diet") in ("veg", "nonveg", "jain") else None,
            )
        except (TypeError, ValueError, ValidationError):
            continue
        if dish.price_rupees > 0 and dish.name.lower() not in seen:
            seen.add(dish.name.lower())
            dishes.append(dish)
    return dishes[:MAX_DISHES]


@lru_cache
def gemini_key() -> str:
    name = os.environ.get("GEMINI_KEY_PARAM")
    if not name:
        raise NotSetUp
    import boto3

    try:
        reply = boto3.client("ssm").get_parameter(Name=name, WithDecryption=True)
    except Exception:
        raise NotSetUp from None
    return reply["Parameter"]["Value"]


def ask_gemini(prompt: str | list, tools: list | None = None) -> str:
    mode = os.environ.get("MENUS", "fake")
    if mode == "off":
        raise NotSetUp
    if mode != "gemini":
        return json.dumps(SAMPLE)
    body = json.dumps({
        "model": os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        "input": prompt,
        "store": False,  # Google would otherwise keep the request for 55 days
        **({"tools": tools} if tools else {}),
    }).encode()  # fmt: skip
    request = urllib.request.Request(
        GEMINI,
        data=body,
        headers={"Content-Type": "application/json", "x-goog-api-key": gemini_key(), "Api-Revision": API_REVISION},
    )
    with urllib.request.urlopen(request, timeout=17) as reply:  # noqa: S310 (a fixed https address)
        return last_text(json.load(reply))


def last_text(reply) -> str:
    """The model's final text. Looked for by shape, so a reply laid out a little differently still works."""
    texts: list[str] = []

    def walk(node):
        if isinstance(node, dict):
            if isinstance(node.get("text"), str):
                texts.append(node["text"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(reply)
    return next((t for t in reversed(texts) if "[" in t), texts[-1] if texts else "")


# Invented, for local use and tests
SAMPLE = [
    {"name": "Sample paneer tikka", "price_rupees": 240, "diet": "veg"},
    {"name": "Sample chicken biryani", "price_rupees": 280, "diet": "nonveg"},
    {"name": "Sample dal", "price_rupees": 160, "diet": None},
]
