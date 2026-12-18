"""Finds real restaurants with Amazon Location Service. See docs/CONTRACT.md decision 17.

Only the search words are sent, never anything about the event or its guests. The
organiser can always type the place by hand, so nothing depends on this working.
"""

import os
import re
from collections.abc import Callable
from functools import lru_cache

from .models import PlaceFound

# Searches start in Mangalore (Hampankatta), so its restaurants come first. Naming another city still finds that city.
MANGALORE = [74.8430, 12.8698]  # longitude, latitude
NEARBY_METRES = 3000
FOOD = {
    "restaurant", "fast_food", "take_out_and_delivery_only", "casual_dining", "fine_dining",
    "cafeteria", "coffee_shop", "coffee-tea", "tea_house", "bar_or_pub", "food_market-stall",
    "food-beverage_specialty_store", "bakery_and_baked_goods_store",
}  # fmt: skip


class SearchLimit(Exception):
    """Today's searches are used up."""


def find_places(query: str, take_search: Callable[[], bool]) -> list[PlaceFound]:
    """Restaurants that match. `take_search` counts one paid search, or says no."""

    def search(text: str, **where) -> list[dict]:
        if not take_search():
            raise SearchLimit
        return ask_amazon(text, **where) if use_amazon() else SAMPLE

    items = search(query, BiasPosition=MANGALORE)
    found = [item for item in items if is_food(item)]
    if not found and items and items[0].get("PlaceType") != "PointOfInterest":
        # "biryani in Indiranagar" can return only Indiranagar. So look for biryani there.
        what, *area = re.split(r"\s+(?:in|near|at|around)\s+", query, maxsplit=1, flags=re.I)
        circle = {"Center": items[0]["Position"], "Radius": NEARBY_METRES}
        nearby = search(what if area else "restaurant", circle=circle)
        found = [item for item in nearby if is_food(item)]
    return [to_place(item) for item in found[:5]]


def is_food(item: dict) -> bool:
    return bool(item.get("FoodTypes") or FOOD & {c.get("Id") for c in item.get("Categories", [])})


def to_place(item: dict) -> PlaceFound:
    name, address = item["Title"], item.get("Address", {})
    # The street or block tells two branches in one area apart.
    detail = address.get("SubDistrict") or address.get("Street")
    parts = [name, detail, address.get("District"), address.get("Locality")]
    place = ", ".join(dict.fromkeys(part for part in parts if part))
    return PlaceFound(
        name=name,
        address=address.get("Label", "").removeprefix(f"{name}, "),
        place=place[:80].rstrip(", "),  # the longest place an event can hold
    )


# Amazon Location Service


def use_amazon() -> bool:
    return os.environ.get("PLACES", "fake") == "amazon"


@lru_cache
def places_client():
    import boto3
    from botocore.config import Config

    # No second try, because each try costs money and someone is waiting.
    config = Config(connect_timeout=1, read_timeout=4, retries={"total_max_attempts": 1})
    return boto3.client("geo-places", config=config)


def ask_amazon(text: str, circle: dict | None = None, **where) -> list[dict]:
    reply = places_client().search_text(
        QueryText=text,
        Filter={"IncludeCountries": ["IND"], **({"Circle": circle} if circle else {})},
        MaxResults=8,
        Language="en",
        IntendedUse="Storage",  # required by AWS, because the chosen place is saved
        **where,
    )
    return reply["ResultItems"]


# Invented, for local use and tests
SAMPLE = [
    {
        "Title": f"Sample {kind}",
        "PlaceType": "PointOfInterest",
        "Address": {
            "Label": f"Sample {kind}, {number} Example Road, Sample Nagar, India",
            "Street": f"{number} Example Road",
            "District": "Sample Nagar",
        },
        "Categories": [{"Id": "restaurant"}],
    }
    for number, kind in enumerate(("Kitchen", "Cafe"), start=1)
]
