# Who's Coming?

**"I'm in if you're in."** Find out who is really coming to a group meal, then plan one fair order within budget.

Built for the WeMakeDevs x AWS Winter Hacks, December 2026.

![The sample event after one yes: ten people are in](docs/images/live-result.png)

*Sample event. All the people are invented.*

## The problem

Group meals stall because everyone waits for someone else. The organiser shares one link. People answer yes, no, or "I'm in if Rahul comes", or "I'm in if at least 5 come". The app works out who is really going and shows each person why. Then it plans one order that is fair and fits the budget.

The app never places or pays for an order.

The idea came from a real lunch. After a Christmas programme, someone offered to treat people, but the offer reached only one group, so others did not know they were invited.

## Try it

- Live link: <https://main.d1rhw40mxoqzpp.amplifyapp.com>
- Open the sample event and answer as Rohan, the one person who has not replied. That one yes takes the headcount from 3 to 10.

| Answer | Order |
| --- | --- |
| <img src="docs/images/answer.png" width="260" alt="The answer screen on a phone"> | <img src="docs/images/plan.png" width="260" alt="The order screen on a phone"> |

## How it decides

**Who is in.** Start with everyone who said yes or "if". Remove anyone whose condition is not true for that group. Repeat until nothing changes. This gives the largest group where every condition is true, and it lets two people who are waiting for each other both come.

**What to order.** An optimisation solver runs five steps, and each keeps the results before it: lowest possible cost, then the best possible result for the worst-off person, then the most liked food in total, then the fewest leftovers, then the lowest cost again.

**Where AI is used.** Only to turn a free-text food note into settings the guest can check. Code makes every decision. If the model is off or fails, keyword matching is used and the screen says "Read without AI".

More detail: [docs/EXPLAIN.md](docs/EXPLAIN.md).

## How it runs on AWS

```mermaid
flowchart LR
    B[Phone browser] --> A[Amplify Hosting<br>website]
    B --> G[API Gateway<br>request limit]
    G --> L[Lambda<br>Python, FastAPI, HiGHS solver]
    L --> D[(DynamoDB<br>events and answers)]
    L -. off by default .-> N[Bedrock, Nova Lite<br>food notes]
    L --> P[Amazon Location Service<br>restaurant search]
    L --> W[CloudWatch<br>7-day logs]
```

| Service | Why |
| --- | --- |
| Amplify Hosting | Serves the website over HTTPS with no server to run |
| API Gateway | Limits request rate and lets only the website call the API from a browser |
| Lambda | Costs nothing while nobody is planning a lunch, and has enough power for the solver |
| DynamoDB | One query reads a whole event, and old events delete themselves after 30 days |
| Amazon Location Service | Finds real restaurants by name, food or area. It gives no menus or prices, so the organiser adds the menu |
| CloudWatch | Errors and timings, with no names, notes, tokens or event ids |
| Bedrock | Reads food notes. Off now, because this AWS account refuses model calls |

Resources and estimated cost: [infra/README.md](infra/README.md).

## Run it on your computer

No AWS account is needed. You need Python, [uv](https://docs.astral.sh/uv/) and Node.js.

```bash
python scripts/tasks.py setup
python scripts/tasks.py dev-backend     # in one terminal
python scripts/tasks.py dev-frontend    # in another, then open http://localhost:5173
```

Tests:

```bash
python scripts/tasks.py test            # backend and website
cd frontend
npx playwright install chromium         # once
npm run e2e                             # stop the two servers above first
```

## Speed

Measured once from India against the live site on 18 December 2026. The API runs in Sydney, the only region this AWS account can use.

| Action | Time |
| --- | --- |
| Load the website page | about 20 ms, from a nearby edge location |
| Check for updates, or save an answer | about 0.3 seconds, nearly all of it the trip to Sydney |
| First request after a quiet spell | about 2.3 seconds, while Lambda starts |
| Plan an order for 10 people | about 0.4 seconds |
| Plan an order for 40 people and 40 dishes | about 0.7 seconds for one generated event |

## Limits

- An event holds up to 40 people and 40 dishes, and is kept for 30 days.
- Only the browser that created an event can organise it, and a guest can change an answer only from the browser they used. If a guest changes phone or browser, the organiser can free their name so they can pick it again.
- Pages check for changes every 3 seconds, so updates are not instant.
- A very large event can reach the 5-second planning limit. The plan is still valid, and the app says it may not be the best one.
- The app does not handle allergies. Tell the restaurant directly.

## What is sample data

The sample event, its people, menu and prices are invented. So is the sample menu on the create page. No user numbers or quotes are claimed anywhere.

## Credits and AI tools

AI tools: [docs/AI_TOOLS.md](docs/AI_TOOLS.md). Fonts and other people's work: [docs/CREDITS.md](docs/CREDITS.md).

Licence: [MIT](LICENSE).
