import json

import pytest
from fastapi.testclient import TestClient

from app import main, menus
from app.store import MemoryStore

client = TestClient(main.app)
URL = "https://example.com/menu"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(main, "store", MemoryStore())
    monkeypatch.setattr(menus, "_memory", {})


@pytest.fixture
def gemini(monkeypatch):
    """Plays Gemini's part. Records each prompt and gives back one reply each."""
    prompts, replies = [], []

    def ask(prompt, tools=None):
        prompts.append(prompt)
        return replies.pop(0)

    monkeypatch.setattr(menus, "ask_gemini", ask)
    return prompts, replies


def test_a_menu_read_from_a_link_is_kept_for_the_next_organiser(gemini):
    prompts, replies = gemini
    replies.append('```json\n[{"name": "Paneer tikka", "price_rupees": 240, "diet": "veg"}]\n```')
    reply = client.post("/menus", json={"place": "Corner Kitchen, MG Road", "url": URL})
    assert reply.status_code == 200
    assert reply.json()["dishes"] == [{"name": "Paneer tikka", "price_rupees": 240, "diet": "veg", "portions_quarters": 4}]
    assert URL in prompts[0]
    # Typed a little differently, it is the same restaurant, and Gemini is not asked again.
    again = client.get("/menus", params={"place": "corner kitchen,  mg road"})
    assert again.json()["source"] == "link" and len(prompts) == 1


def test_only_real_priced_dishes_are_kept():
    text = json.dumps([
        {"name": "Dal", "price_rupees": 120, "diet": "maybe"},  # unknown diet: the organiser chooses
        {"name": "dal", "price_rupees": 130},  # the same dish twice
        {"name": "Water", "price_rupees": 0},
        {"name": "", "price_rupees": 100},
        {"name": "Naan", "price_rupees": "about 40"},
    ])  # fmt: skip
    assert [(d.name, d.diet) for d in menus.parse("Here you go: " + text)] == [("Dal", None)]
    assert menus.parse("Sorry, I cannot open that page.") == []


def test_zomato_and_swiggy_are_refused_and_nothing_is_asked(gemini):
    prompts, _ = gemini
    for url in ("https://www.zomato.com/bangalore/x/order", "https://swiggy.com/restaurants/x"):
        reply = client.post("/menus", json={"place": "Corner Kitchen", "url": url})
        assert reply.status_code == 422 and "do not allow" in reply.json()["detail"]
    assert prompts == []


def test_a_page_with_no_dishes_asks_for_a_paste(gemini):
    gemini[1].append("[]")
    reply = client.post("/menus", json={"place": "Corner Kitchen", "url": URL})
    assert reply.status_code == 422 and "paste" in reply.json()["detail"]


def test_reads_stop_at_the_daily_limit(gemini, monkeypatch):
    monkeypatch.setattr(main, "MENU_READS_A_DAY", 1)
    gemini[1].extend(['[{"name": "Dal", "price_rupees": 120}]'] * 2)
    assert client.post("/menus", json={"place": "A place", "url": URL}).status_code == 200
    assert client.post("/menus", json={"place": "A place", "url": URL}).status_code == 429


def test_with_no_key_stored_it_says_to_paste(monkeypatch):
    monkeypatch.setenv("MENUS", "gemini")
    monkeypatch.delenv("GEMINI_KEY_PARAM", raising=False)
    menus.gemini_key.cache_clear()
    reply = client.post("/menus", json={"place": "Corner Kitchen", "url": URL})
    assert reply.status_code == 503 and "not set up" in reply.json()["detail"]


def test_a_new_event_shares_its_menu_for_that_restaurant():
    data = {
        "title": "Lunch", "host_name": "Meera", "budget_rupees": 1000, "place": "Corner Kitchen",
        "menu": [{"id": "dal", "name": "Dal", "price_rupees": 120, "portions_quarters": 4, "diet": "jain"}],
    }  # fmt: skip
    assert client.post("/events", json=data).status_code == 201
    found = client.get("/menus", params={"place": "Corner Kitchen"}).json()
    assert found["source"] == "organiser" and found["dishes"][0]["name"] == "Dal"
    assert client.get("/menus", params={"place": "Somewhere else"}).status_code == 404


def test_the_final_text_is_found_in_a_reply_of_any_shape():
    reply = {"outputs": [{"type": "thought", "text": "Looking"}, {"type": "text", "text": '[{"name": "Dal"}]'}]}
    assert menus.last_text(reply) == '[{"name": "Dal"}]'


def test_switched_off_it_says_to_paste_and_never_gives_sample_dishes(monkeypatch):
    monkeypatch.setenv("MENUS", "off")
    reply = client.post("/menus", json={"place": "Corner Kitchen", "url": URL})
    assert reply.status_code == 503 and "not set up" in reply.json()["detail"]


def test_the_built_in_sample_menu_is_never_shared():
    data = {
        "title": "Lunch", "host_name": "Meera", "budget_rupees": 1000, "place": "Real Place", "share_menu": False,
        "menu": [{"id": "dal", "name": "Dal", "price_rupees": 120, "portions_quarters": 4, "diet": "jain"}],
    }  # fmt: skip
    assert client.post("/events", json=data).status_code == 201
    assert client.get("/menus", params={"place": "Real Place"}).status_code == 404


def test_every_branch_in_a_city_shares_one_menu():
    assert menus.key_of("KFC, Karnad Sadashiva Rao Road, Hampankatta, Mangaluru") == "kfc mangaluru"
    assert menus.key_of("KFC, Kambala Road, Ashok Nagar, Mangaluru") == "kfc mangaluru"
    assert menus.key_of("KFC, Main Road, Indiranagar, Bengaluru") == "kfc bengaluru"
    assert menus.key_of("Corner Kitchen") == "corner kitchen"
    assert menus.key_of("Corner Kitchen, MG Road") == "corner kitchen mg road"  # typed: nothing dropped


PHOTO = "A" * 200  # stands in for a base64 JPEG


def test_menu_photos_of_one_restaurant_on_one_day_add_up(gemini):
    prompts, replies = gemini
    replies.extend(['[{"name": "Dal", "price_rupees": 120}]', '[{"name": "Naan", "price_rupees": 40}, {"name": "dal", "price_rupees": 130}]'])
    for _ in range(2):
        reply = client.post("/menus/photo", json={"place": "Hao Ming, Balmatta Road, Bendoor, Mangaluru", "image": PHOTO})
        assert reply.status_code == 200
    assert [(d["name"], d["price_rupees"]) for d in reply.json()["dishes"]] == [("Naan", 40), ("dal", 130)]  # the newer price wins
    assert reply.json()["source"] == "photo"
    assert prompts[0][1] == {"type": "image", "data": PHOTO, "mime_type": "image/jpeg"}


def test_a_photo_that_is_not_an_image_is_refused(gemini):
    reply = client.post("/menus/photo", json={"place": "Hao Ming", "image": "not base64!"})
    assert reply.status_code == 422 and gemini[0] == []
