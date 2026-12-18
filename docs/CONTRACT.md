# API contract and shared decisions

The exact shapes are in `backend/app/models.py`. The website copy is `frontend/src/types.ts`. Changes go through the lead.

## Calls

| Call | Header | Body | Returns |
| --- | --- | --- | --- |
| `POST /events` | | `EventIn` | 201 `Created` |
| `GET /events/{id}` | | | `EventView` |
| `PATCH /events/{id}` | `X-Organiser-Token` | `EventPatch` | `EventView` |
| `POST /events/{id}/people` | | `PersonJoin` | 201 `Joined` |
| `PUT /events/{id}/people/{pid}` | `X-Edit-Token` | `AnswerIn` | `EventView` |
| `POST /events/{id}/people/{pid}/note` | `X-Edit-Token` | `NoteIn` | `NoteReading` |
| `POST /events/{id}/order` | `X-Organiser-Token` | | `OrderPlan` |
| `POST /demo` | | | 201 `DemoCreated` |
| `POST /places` | | `PlaceSearch` | `PlacesFound` |
| `GET /menus?place=` | | | `MenuFound`, or 404 when none is saved |
| `POST /menus` | | `MenuRead` | `MenuFound` |
| `POST /menus/photo` | | `MenuPhoto` | `MenuFound` |
| `GET /health` | | | `{"status": "ok"}` |

## Errors

Every error body is `{"detail": "<one plain sentence>"}`, including validation errors.

| Code | Meaning |
| --- | --- |
| 403 | Missing or wrong token |
| 404 | No such event or person |
| 409 | Name already claimed or already on the list, event locked, event full, or the plan is out of date |
| 413 | Request body over 64 KB |
| 422 | Bad input |
| 429 | Restaurant searches for today are used up |
| 503 | Many people saved at once and every retry failed, or the restaurant search is not working. Safe to try again |

## Decisions added to the specification

1. `POST .../note` is new. The guest sees what was understood and can correct it. Nothing is saved until `PUT`.
2. `Person.avoided` is new. The planner treats an avoided dish as one the person cannot eat.
3. `POST .../order` stores the plan on the event but the public view hides it. `PATCH {"plan_confirmed": true}` confirms it, locks answers and makes it public. If answers, menu or budget changed since planning, confirming returns 409. Only a plan with status `ok` can be confirmed.
4. Unlocking, or changing the menu or money settings, clears the plan and its confirmation.
5. While an event is locked, joining and saving answers return 409.
6. `liked`, `avoided` and `needs_people` may only hold ids that exist in the event. A person cannot need themselves. Anything else is 422.
7. `needs_people` and `needs_total` are stored as 0 and empty unless the answer is `if`.
8. Money is whole paise in plans, whole rupees in settings.
9. If the menu changes, dish ids that no longer exist are ignored, not errors.
10. `NoteIn.diet` is optional. The website sends the diet on the form, so a vegetarian who has not saved yet is never offered chicken.
11. Planning again after confirming returns 409 until the organiser unlocks the event.
12. The host is not added to the people list automatically.
13. The website makes the edit token and sends it as `PersonJoin.edit_token`. It keeps the token before sending. If the reply is lost, sending the same request again returns the same answer instead of 409. Without the field, the API makes a token.
14. `PATCH {"free_person": id}` lets someone pick that name again, for a guest who changed phone or browser. The answer stays. The old token stops working.
15. Names are compared without capitals, extra spaces or hidden characters. A name that shows as nothing is 422.
16. Always show `OrderPlan.reason`. A plan can be `no_dish` with nobody listed in `people_without_dish`, when 20 of each dish is still not enough food. A plan can be `ok` with a reason saying time ran out, so it may not be the fairest or cheapest.
17. `POST /places` finds restaurants in India from a few words. It is optional: the place can always be typed. If only an area is found, it searches again within 3 km of it. Everyone together gets 100 searches a day, counted before each call to AWS. Results are marked for storage because the chosen place is saved, and the page links to the AWS data sources, both of which AWS requires.
18. Restaurant menus are shared between organisers in their own table, keyed by the place text in lower case with punctuation removed, and kept 90 days. Creating an event with a place and a menu saves it. `POST /menus` asks Google's Gemini (URL context tool, never Google Search grounding, whose terms forbid caching) to read the menu page the organiser links to. Only dishes with a printed price are kept, a dish with no clear diet is left for the organiser, and every dish is checked before use. Zomato and Swiggy links are refused because their terms forbid it. `POST /menus/photo` sends a menu photo or screenshot, made smaller by the browser, to Gemini the same way; photos of one restaurant on one day are joined, so a menu can be photographed page by page. Requests are sent with `store: false`, so Google does not keep them. Everyone together gets 30 reads a day, links and photos counted together. The Lambda keeps a 10 minute copy in memory in front of the table.

## Backend settings (environment variables)

| Name | Values | Default |
| --- | --- | --- |
| `STORE` | `memory`, `dynamodb` | `memory` |
| `NOTES` | `fake`, `bedrock` | `fake` |
| `PLACES` | `fake` (invented samples), `amazon` | `fake` |
| `TABLE_NAME` | DynamoDB table name | |
| `MODEL_ID` | Bedrock model id | `amazon.nova-lite-v1:0` |
| `MENUS` | `fake` (invented sample dishes), `gemini` | `fake` |
| `MENUS_TABLE` | DynamoDB table for shared menus. Unset keeps them in memory only | |
| `GEMINI_KEY_PARAM` | Parameter Store name of the Gemini key (SecureString) | |
| `GEMINI_MODEL` | Gemini model id | `gemini-3.5-flash-lite` |
| `ALLOWED_ORIGIN` | Website address for browser access | `http://localhost:5173` |

The Lambda handler is `app.main.handler`. `boto3` comes from the Lambda runtime and is not packaged.

## Website

- Addresses: `/`, `/new`, `/e/{id}`, `/e/{id}/answer`, `/e/{id}/plan`, `/e/{id}/bill`.
- `VITE_API_URL` sets the API address, default `http://localhost:8000`. `VITE_FAKE=1` uses built-in sample data and no API.
- A half-finished event or answer is kept in the browser (local storage) for 3 days, until it is created, saved or cleared. It is not sent anywhere.
- Tokens live in browser storage, keyed by event id. They never appear in an address.
