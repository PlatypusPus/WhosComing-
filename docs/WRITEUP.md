# Submission writeup (draft)

**Who's Coming?** finds out who is really coming to a group meal, then plans one fair order within budget.

## The problem

After a Christmas programme, someone offered to treat people to lunch. The offer reached only one group, so others did not know they were invited. Group meals fail in small ways like this all the time, and the most common one is waiting. "I'll come if Rahul comes." Rahul is saying the same about you.

## What it does

The organiser shares one link. Nobody needs an account. Each guest answers yes, no, or "I'm in if...", naming people or a minimum number. The app works out the largest group in which every condition is true and tells each person why they are in or still waiting. One yes can bring in a whole table, and everyone sees it happen.

Then it plans the order. Everyone gets enough food they can eat, the budget holds, and the person who gets the least of what they like gets as much as possible. The organiser confirms. The app never places or pays for an order.

After the meal, the organiser can split the real bill. It starts from the confirmed order, so each dish is already split by who ate it. A photo of the bill is read on the phone itself and never uploaded; the organiser checks the items it found. Tax and service are shared in proportion to what each person had, every amount is worked out in whole paise so the parts add up exactly, and at a food court each counter's bill can be added with who paid, so the app says who pays whom.

## How it is built

- **The decisions are code, not AI.** Conditions are solved by starting with everyone who might come and removing people whose condition fails, until nothing changes. The order is solved in five steps with the HiGHS solver, then every rule is checked again before anyone sees it.
- **On AWS:** Amplify Hosting for the website, API Gateway and Lambda for the API, DynamoDB for events, Amazon Location Service to find restaurants, CloudWatch for logs, and CloudFormation to create it all from one file. It is designed to cost almost nothing when nobody is using it.
- **Reading a bill photo** uses Tesseract.js, an open-source text reader that runs in the browser. Code then picks out prices and the total and checks they add up.
- **AI has one small job:** turning a food note into settings the guest can check. Amazon Bedrock support is built, but the account refuses model calls, so the live app uses keyword matching and says "Read without AI".

## What was hard

- Our first idea for the order was to minimise waste and cost. In testing, it bought the cheapest dish for all 8 people. Solving fairness first fixed it.
- Bill photos. On real receipts the reader often split item names and prices into separate columns, so the app rebuilds each row from where the text sits on the photo. It also tries a second way when the numbers do not add up, and warns when an item seems to be missing.
- If a phone loses connection at the wrong moment, a guest could be locked out of their own name. The guest's browser now makes its secret token before sending, so trying again is safe.

## How it was tested

Automated backend, website and browser tests, including a comparison of the group logic with a brute-force search on 3,000 random cases. A separate AI review tried to break the finished app and found 12 defects. All were fixed, with tests for the ones that could be tested.

## AI tools used

See [AI_TOOLS.md](AI_TOOLS.md). Claude Code wrote most of the code, directed by Shovn.

## What is sample data

The sample event, its people, menu and prices are invented.
