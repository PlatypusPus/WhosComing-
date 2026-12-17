# How it works, in plain words

Notes for explaining the project out loud. File names show where to look.

## 1. Who is coming (`backend/app/resolver.py`)

People answer yes, no, or "I'm in if...". A condition can name people, set a minimum number, or both.

1. Start with everyone who said yes or "if". This is the most hopeful group possible.
2. Remove each "if" person whose condition is not true for the current group.
3. Removing someone can break another person's condition, so repeat until nobody is removed.

**Why it stops.** Each round removes at least one person or ends the loop. With 40 people there can be at most 40 removing rounds.

**Why start full and remove, not start empty and add?** Take "A if B" and "B if A". Starting empty, neither can go first, so both wait forever. Starting full, both conditions are already true, so both stay.

**Why the answer is the largest valid group.** More people can only help a condition, never hurt it. So nobody who belongs to any valid group is ever removed. A test compares 3,000 random cases with a brute-force search.

## 2. What to order (`backend/app/order.py`)

Food is counted in quarters of a portion and money in paise, so everything is a whole number. A solver called HiGHS picks how many of each dish to buy and who gets how many quarters. Some rules always hold: everyone gets exactly what they need, only from dishes they can eat, and no dish is shared beyond what was bought.

It solves five times. Each step keeps the results of the steps before it.

| Step | Question | Why |
| --- | --- | --- |
| 1 | What is the lowest possible cost? | Shows whether the budget can work at all |
| 2 | How high can the lowest liked share go? | Fairness: help the worst-off person first |
| 3 | How much liked food can people get in total? | Then make everyone else happier |
| 4 | How few leftovers? | Then cut waste |
| 5 | What is the lowest cost now? | Then save money |

**Why not one combined score?** In early testing, aiming only for low waste and cost ordered the cheapest dish for all 8 people. A combined score also needs weights that nobody can defend. An order of priorities can be said in one sentence.

**Why check again afterwards?** The solver uses decimal numbers. The code rounds its answer and tests every rule again in plain Python. A plan that fails is never shown.

## 3. How data is stored (`backend/app/store.py`)

One DynamoDB table. All items for an event share the key `EVENT#<id>`. One item, `META`, holds the event. Each person is a separate `PERSON#<id>` item. One query reads the whole event. Items expire after 30 days.

**Two people saving at once.** Each event has a version number. A save only works if the version is still the one that was loaded. If not, the code loads again and retries. That single rule stops two people claiming one name, passing the 40 person limit, answering after a lock, and confirming an out-of-date plan.

**No accounts.** The event id is 128 random bits, so it cannot be guessed. The organiser and each guest get a secret token kept in their browser. The table stores only a hash of it, so reading the table does not reveal any token.

**A reply that gets lost.** A phone can send "I am Asha" and lose connection before the reply. The phone makes and keeps its secret token before sending, so it can safely send the same request again and get the same answer. If a guest changes browser, the organiser can free their name.

## 4. What each AWS service does (`infra/template.yaml`)

| Service | Job |
| --- | --- |
| Amplify Hosting | Serves the website |
| API Gateway | Public address of the API, limits request rate, allows only our website's address in browsers |
| Lambda | Runs the Python code only when a request arrives |
| DynamoDB | Stores events and answers |
| Amazon Location Service | Finds restaurants for the Place box. It receives only the search words. 100 searches a day at most, because each one costs money |
| CloudWatch | Keeps logs for 7 days, with no names, notes, tokens or event ids |
| Bedrock | Can read food notes. Off for now, because the account refuses model calls |
| CloudFormation | Creates all of this from one file |

## 5. Food notes (`backend/app/notes.py`)

A note such as "very hungry, no egg" becomes settings the guest can check and correct. The note is treated as data, never as instructions. Only dish ids on this menu are accepted, and the reply has no diet field, so a note cannot change a diet. If the AI model is off or fails, simple keyword matching is used and the screen says "Read without AI".

## 6. Three trade-offs

1. **Checking every 3 seconds instead of WebSockets.** Simpler and easy to recover after a dropped connection. The cost is more requests and a delay of up to about 3 seconds.
2. **One version number per event instead of one per person.** Easy to prove correct. The cost is that two people answering at the same moment make one of them retry.
3. **Strict priorities instead of a balanced score.** Easy to explain. The cost is that a small gain in fairness always wins, even if it costs much more within the budget.
