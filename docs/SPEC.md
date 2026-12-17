# Product specification

Section numbers match the original handover. Additions made while building are in `docs/CONTRACT.md`.

## 4. Scope

**Must have**
1. Create event, share link, answer without logging in
2. Conditional answer resolver with a clear reason for every person
3. Fair group order with a budget
4. Free-text food notes read by Amazon Bedrock, with a fallback
5. Sample event that judges can open in one click
6. Deployed on AWS, with infrastructure as code

**Do not build:** curfew timing, travel times, notifications, live Swiggy data, WhatsApp, user accounts, payments, menu photo reading. The menu is typed or pasted by the organiser.

**If time runs short,** cut in this order: free-text notes, visual polish, order planner. The resolver must always work.

## 5. Architecture

| Part | Choice | Job |
| --- | --- | --- |
| Website | React, Vite, TypeScript on AWS Amplify Hosting | Mobile-first screens |
| API | Python 3.13, FastAPI with Mangum on AWS Lambda behind API Gateway (HTTP API) | All logic |
| Storage | Amazon DynamoDB, one table, on-demand | Events and answers |
| Food notes | Amazon Bedrock, Nova Lite | Free text to settings |
| Order planner | HiGHS solver (`highspy`) inside Lambda | Integer optimisation |
| Logs | Amazon CloudWatch, 7-day retention | Errors and timings |
| Infrastructure | AWS Serverless Application Model template | One-command deploy |

- Install Lambda packages as Linux x86_64 wheels (`--platform manylinux2014_x86_64 --only-binary=:all:`). A test install of FastAPI, Mangum, Pydantic, NumPy and highspy came to about 74 MB unpacked, inside Lambda's 250 MB limit.
- Local mode must need no AWS account: an in-memory store and a fake notes reader, chosen by environment variable.
- The website checks for updates every 3 seconds. No WebSockets.
- Throttle the API in API Gateway. New accounts can have low Lambda concurrency limits, so do not reserve concurrency.
- Give Lambda permission only for its own table and the one model.

### Repository layout and ownership

```
backend/app/resolver.py      Agent A
backend/app/order.py         Agent B
backend/app/main.py, store.py, notes.py, models.py   Agent C
frontend/                    Agent D
infra/, scripts/, Makefile   Agent E
docs/, README.md, CLAUDE.md  Lead
```

Agents edit only their own files. Tests sit with the owner, in `backend/tests/` or `frontend/`. Interface changes go through the lead.

### Data

DynamoDB key: `PK = EVENT#<id>`, `SK = META` or `PERSON#<id>`. Expire events after 30 days. Use an unguessable event id of at least 128 random bits.

```
Event:  id, title, host_name, host_is_treating, when, place, note,
        budget_rupees, tax_percent, fee_rupees, menu[], locked, organiser_token_hash
Person: id, name, edit_token_hash, answer: yes | no | if | none,
        needs_people: [person id], needs_total: int (0 means none),
        diet: nonveg | veg | jain, hunger: small | normal | large,
        liked: [dish id], food_note
Dish:   id, name, price_rupees, portions_quarters, diet: nonveg | veg | jain
```

- `diet` on a dish is the strictest diet that can eat it. Vegetarians can eat veg and jain dishes. Jain guests can eat only jain dishes.
- The organiser adds expected names at creation. A guest picks an unclaimed name or adds a new one, and receives an edit token stored in their browser. Store only token hashes.
- Conditions refer to person ids, never to typed names.

### API contract

| Call | Purpose |
| --- | --- |
| `POST /events` | Create. Returns event id and organiser token |
| `GET /events/{id}` | Public view with resolver result. Never returns tokens, hashes or raw food notes |
| `POST /events/{id}/people` | Claim or add a name. Returns edit token |
| `PUT /events/{id}/people/{pid}` | Save answer. Needs the edit token |
| `PATCH /events/{id}` | Edit menu and budget, lock or unlock. Needs the organiser token |
| `POST /events/{id}/order` | Plan the order for people who are in. Needs the organiser token |
| `POST /demo` | Create a fresh sample event and return its link |

Send tokens in a header, never in a web address. Limit an event to 40 people, 40 dishes, and 300 characters per note.

## 6. Core logic

### 6.1 Resolver (Agent A)

Pure function, no input or output calls.

1. Start with everyone who answered `yes` or `if`.
2. Remove every `if` person whose condition fails against the current group. `needs_people` must all be in the group. `needs_total` counts everyone in the group, including that person. If both are set, both must hold.
3. Repeat until nothing changes.

This gives the largest group in which every condition is true. It is what lets two people who are each waiting for the other both say yes.

Return for each person: `in`, `waiting`, `out` or `no_reply`, plus a reason such as "Waiting for Rahul" or "Needs 2 more people".

**These results were checked by running them. They must pass:**

| Case | Answers | Who is in |
| --- | --- | --- |
| Mutual | A if B, B if A | A, B |
| Chain | A yes, B if A, C if B | A, B, C |
| Chain drops | A no, B if A, C if B | nobody |
| Minimum not met | A yes, B yes, C if 4 come | A, B |
| Minimum met together | A yes, B if 3 come, C if 3 come | A, B, C |
| Broken loop | A if B, B if A and C, C no | nobody |
| No reply | A if Z (no reply), B yes | B |

Also add a random test: for up to 6 people, compare with a brute-force search for the largest valid group, 3,000 cases.

### 6.2 Fair order (Agent B)

Do **not** simply minimise waste and cost. In testing, that ordered the cheapest dish for all 8 people.

- Units: portions in whole quarters. Small 3, normal 4, large 6. Money in whole paise.
- Variables: number of each dish ordered (0 to 20), and quarters of each dish given to each person.
- Always true: each person gets exactly their need, only from dishes they can eat, and no dish is shared beyond what was ordered.

Solve in this order, fixing each result before the next:
1. Lowest possible cost. If no plan exists, name who has no suitable dish. If the lowest cost is over budget, return that minimum.
2. Maximise the lowest share of liked food anyone gets. This is the fairness step.
3. Maximise total liked food.
4. Minimise leftovers.
5. Minimise cost.

People with no usable liked dish are left out of steps 2 and 3, but still get a full portion. Give the solver a 5-second limit and return a clear message if it runs out. Show each person's share, the total with tax and fees, leftovers, and a one-line reason.

**Checked results.** Menu: veg biryani 180 rupees, 4 quarters, veg. Paneer curry 220, 6, veg. Chicken biryani 240, 6, nonveg. Dal rice 120, 4, jain. Tax 5%, no fee. Guests, all normal hunger: 4 nonveg who like chicken biryani, 3 veg who like paneer curry, 1 jain who likes dal rice.

| Budget | Expected |
| --- | --- |
| 1700 or 1500 | 3 chicken biryani, 2 paneer curry, 1 dal rice. Total 1344. Leftover 2 quarters. Lowest liked share 1.0 |
| 1200 | 1 chicken biryani, 3 paneer curry, 2 dal rice. Total 1197. No leftovers. Lowest liked share 0.25 |
| 1000 | Over budget. Minimum 1008 |

Add tests that a vegetarian never receives a nonveg dish and a jain guest receives only jain dishes.

### 6.3 Food notes (Agent C)

Bedrock turns a note such as "very hungry, not spicy, no egg" into strict JSON: hunger, liked dish ids and avoided dish ids.

- Treat the note as data, never as instructions. Validate the reply and accept only dish ids on this menu.
- A note can never loosen a diet the person selected.
- Show the guest what was understood and let them correct it before saving.
- Temperature 0, at most 300 output tokens, 5-second timeout, one call per changed note.
- On any failure, use simple keyword matching and say "Read without AI".
- Do not claim to handle allergies. Show: "Have an allergy? Tell the restaurant directly."

## 7. Screens (Agent D)

Design for a 360-pixel phone first. Warm, friendly and original, not a default template. Must be keyboard usable with readable contrast.

1. **Home:** one-line promise, "Create an event", "Try the sample event"
2. **Create:** title, time, place, who is treating, names, budget, menu
3. **Answer:** pick your name, then Yes, No, or "I'm in if...", with a person picker and a minimum number. Then diet, hunger, liked dishes, note
4. **Live result:** large headcount, people grouped by in, waiting, out and no reply, each with a reason. When a condition is met, people visibly move into "in". This is the main video moment
5. **Plan:** the order, total, leftovers, each share, and "Confirm plan"

Every screen needs loading, empty and error states. The sample event has 12 invented people whose answers unlock in a chain when one "no reply" person is changed to yes. Label it "Sample event".
