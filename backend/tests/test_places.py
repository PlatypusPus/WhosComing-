from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from test_store import store, table  # noqa: F401  both stores

from app import main, places
from app.store import MemoryStore


def item(title, categories=("restaurant",), kind="PointOfInterest", **address):
    return {
        "Title": title,
        "PlaceType": kind,
        "Position": [77.6, 12.9],
        "Address": {"Label": f"{title}, Somewhere, India", **address},
        "Categories": [{"Id": category} for category in categories],
    }


@pytest.fixture
def amazon(monkeypatch):
    """Plays Amazon's part. Give it one list of results for each search."""
    calls, replies = [], []

    class Client:
        def search_text(self, **request):
            calls.append(request)
            reply = replies.pop(0)
            if isinstance(reply, Exception):
                raise reply
            return {"ResultItems": reply}

    monkeypatch.setenv("PLACES", "amazon")
    monkeypatch.setattr(places, "places_client", Client)
    monkeypatch.setattr(main, "store", MemoryStore())
    return calls, replies


def search(query="biryani in Indiranagar"):
    return TestClient(main.app).post("/places", json={"query": query})


def test_finds_food_places_and_tells_branches_apart(amazon):
    calls, replies = amazon
    area = {"District": "Koramangala", "Locality": "Bengaluru"}
    replies.append([
        item("Meghana Foods", SubDistrict="4th Block", Street="100 Feet Road", **area),
        item("Meghana Foods", Street="Main Road", **area),
        item("State Bank", ["bank"], **area),
    ])  # fmt: skip
    found = search("Meghana Foods Koramangala").json()["places"]
    assert [place["place"] for place in found] == [
        "Meghana Foods, 4th Block, Koramangala, Bengaluru",
        "Meghana Foods, Main Road, Koramangala, Bengaluru",
    ]
    assert found[0]["address"] == "Somewhere, India"
    assert len(calls) == 1
    assert calls[0]["IntendedUse"] == "Storage"  # AWS requires it for saved results
    assert calls[0]["BiasPosition"] == places.MANGALORE  # Mangalore's restaurants come first


@pytest.mark.parametrize(
    ("query", "second"),
    [("biryani in Indiranagar", "biryani"), ("Indiranagar Bengaluru", "restaurant")],
)
def test_searches_inside_an_area_when_only_the_area_is_found(amazon, query, second):
    calls, replies = amazon
    replies += [[item("Indiranagar", [], "District")], [item("Biryani Point")]]
    assert [place["name"] for place in search(query).json()["places"]] == ["Biryani Point"]
    assert calls[1]["QueryText"] == second
    assert calls[1]["Filter"]["Circle"]["Center"] == [77.6, 12.9]
    assert "BiasPosition" not in calls[1]  # AWS allows only one of the two


def test_long_names_still_fit_in_an_event(amazon):
    amazon[1].append([item("A" * 78, District="Bandra")])
    assert len(search().json()["places"][0]["place"]) <= 80


def test_nothing_found_is_not_an_error(amazon):
    amazon[1].append([])
    assert search().json() == {"places": []}


def test_a_failed_search_is_a_plain_sentence_and_a_safe_log(amazon, caplog):
    amazon[1].append(RuntimeError("biryani in Indiranagar"))
    reply = search()
    assert reply.status_code == 503
    assert "type the place" in reply.json()["detail"]
    assert "RuntimeError" in caplog.text
    assert "Indiranagar" not in caplog.text


def test_the_daily_limit_stops_paid_searches(amazon, monkeypatch):
    calls, replies = amazon
    monkeypatch.setattr(main, "SEARCHES_A_DAY", 1)
    replies.append([item("Indiranagar", [], "District")])
    assert search().status_code == 429  # the second search of this request is over the limit
    assert search().status_code == 429
    assert len(calls) == 1


def test_local_use_gives_marked_samples_and_calls_nobody(monkeypatch):
    monkeypatch.delenv("PLACES", raising=False)
    found = search().json()["places"]
    assert found and all(place["name"].startswith("Sample") for place in found)


@pytest.mark.parametrize("query", ["", "  a ", "x" * 81])
def test_bad_searches_are_refused(query):
    assert search(query).status_code == 422


def test_many_searches_at_once_cannot_pass_the_limit(store):  # noqa: F811
    with ThreadPoolExecutor(10) as pool:
        taken = Counter(pool.map(lambda _: store.take_search(7), range(20)))
    assert taken == {True: 7, False: 13}
