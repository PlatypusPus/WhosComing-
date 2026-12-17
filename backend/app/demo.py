"""The sample event. Owner: Agent C. Every person here is invented.

Only Meera, Arjun and Fatima are in at first. When Rohan says yes, this happens:
Rohan -> Priya -> Dev -> Sana and Imran together -> Jignesh (needs 9) -> Nisha (needs 10).
Kabir said no, so Tara, who is waiting for him, never gets in.
"""

from datetime import datetime, timedelta

from .models import Dish, EventIn

UNLOCK = "Rohan"  # the only person who has not replied

# Fields of a saved Person, except that needs_people holds names until main.py adds ids.
ANSWERS: dict[str, dict] = {
    "Meera": {
        "answer": "yes",
        "diet": "veg",
        "liked": ["paneer-masala", "veg-biryani"],
    },
    "Arjun": {
        "answer": "yes",
        "hunger": "large",
        "liked": ["chicken-biryani"],
        "food_note": "Very hungry, love chicken",
    },
    "Fatima": {
        "answer": "yes",
        "liked": ["fish-curry", "chicken-biryani"],
    },
    "Priya": {
        "answer": "if",
        "needs_people": ["Rohan"],
        "diet": "veg",
        "hunger": "small",
        "liked": ["chole-kulche"],
        "food_note": "Light eater",
    },
    "Dev": {
        "answer": "if",
        "needs_people": ["Priya"],
        "hunger": "large",
        "liked": ["chicken-biryani", "egg-curry"],
        "avoided": ["fish-curry"],
        "food_note": "Very hungry, no fish",
    },
    "Sana": {
        "answer": "if",
        "needs_people": ["Imran"],
        "hunger": "small",
        "liked": ["veg-biryani"],
        "avoided": ["egg-curry"],
        "food_note": "Not very hungry, no egg",
    },
    "Imran": {
        "answer": "if",
        "needs_people": ["Sana", "Dev"],
        "liked": ["fish-curry"],
    },
    "Jignesh": {
        "answer": "if",
        "needs_total": 9,
        "diet": "jain",
        "liked": ["jain-pulao"],
    },
    "Nisha": {
        "answer": "if",
        "needs_total": 10,
        "diet": "jain",
        "hunger": "small",
        "liked": ["moong-khichdi"],
    },
    "Kabir": {"answer": "no"},
    "Tara": {
        "answer": "if",
        "needs_people": ["Kabir"],
        "diet": "veg",
        "liked": ["paneer-masala"],
    },
}


def next_sunday() -> str:
    today = datetime.now()
    days = 7 - (today.weekday() + 1) % 7  # 1 to 7, because Monday is weekday 0
    return (today + timedelta(days=days)).strftime("%Y-%m-%dT13:00")


def dish(dish_id: str, name: str, price: int, quarters: int, diet: str) -> Dish:
    return Dish(id=dish_id, name=name, price_rupees=price, portions_quarters=quarters, diet=diet)


def sample_event() -> EventIn:
    return EventIn(
        title="Sample event: Sunday team lunch",
        host_name="Meera",
        host_is_treating=True,
        when=next_sunday(),
        place="Meera's terrace",
        note="This is a sample event. The people and prices are invented.",
        names=[*ANSWERS, UNLOCK],
        budget_rupees=3000,
        tax_percent=5,
        fee_rupees=60,
        menu=[
            dish("chicken-biryani", "Chicken biryani", 260, 6, "nonveg"),
            dish("fish-curry", "Fish curry", 280, 5, "nonveg"),
            dish("egg-curry", "Egg curry", 170, 5, "nonveg"),
            dish("paneer-masala", "Paneer butter masala", 240, 6, "veg"),
            dish("veg-biryani", "Veg biryani", 190, 5, "veg"),
            dish("chole-kulche", "Chole kulche", 140, 4, "veg"),
            dish("jain-pulao", "Jain vegetable pulao", 170, 5, "jain"),
            dish("moong-khichdi", "Moong dal khichdi", 130, 4, "jain"),
        ],
    )
