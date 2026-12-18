# Status

Updated: 19 December 2026

## Section 3 check results
| Check | Result |
| --- | --- |
| AWS Command Line Interface | Installed, version 2.44.2, at `C:/Users/kazuh/AppData/Local/Programs/Amazon/AWSCLIV2/aws.exe` |
| `aws sts get-caller-identity --profile whoscoming` | Passed. Signed in through `aws login` |
| `aws freetier get-account-plan-state` | Plan FREE, status ACTIVE, 120 US dollars credit, expires 17 June 2027 |
| Bedrock `amazon.nova-lite-v1:0` in Sydney | Failed: `ValidationException ... Operation not allowed` |
| Bedrock other models tried | `apac.amazon.nova-lite-v1:0`, `mistral.ministral-3-8b-instruct`, `openai.gpt-oss-20b-1:0`: all `Operation not allowed` |
| Toolkit wizard (`aws configure agent-toolkit`) | Done. `aws-mcp` set to profile `whoscoming` in `~/.claude.json` and OpenCode config. `list-available-skills` returned 139 skills |
| 20 US dollar budget alert | Done. Budget `whoscoming-monthly`, 20 US dollars a month, emails at 50% and 100% of actual spend |

Bedrock note: every model is refused, so it looks like an account-level block on the Free plan, not a model choice. AWS lists Nova Lite as directly callable in Sydney and lists Bedrock as a supported Free plan service, so this may clear later. The app uses keyword matching until a real call works. To switch, deploy with `--notes bedrock`. Do not upgrade the plan.

## Where the plan lives
- `docs/SPEC.md`: product specification. `docs/CONTRACT.md`: API contract and decisions added while building.
- `docs/HANDOVER.local.md`: full handover with phases and stop points. Ignored by Git because it has private planning notes.

## Phases
| Phase | State |
| --- | --- |
| 0 Foundation | Done. Backend health check answers, website shows sample data |
| 1 Parallel build | Done. Agents A to E merged. 301 backend tests and 19 website tests pass |
| 2 Join up | Done. Browser test passes with an organiser and two guests in separate sessions, plus the sample event. Screenshots checked at 360 and 1280 pixels |
| 3 Independent review | Done. 12 defects found (1 high, 4 medium, 7 low), all fixed. 314 backend, 20 website and 10 browser tests pass |
| 4 Deploy | Deployed on 18 December 2026 with Shovn's approval: <https://main.d1rhw40mxoqzpp.amplifyapp.com>. All 10 browser tests pass against the live site. Direct links, security headers and the website-only browser rule checked. Logs read in full after testing (1,385 lines): no names, notes, tokens, event ids or addresses, and no server errors. Two real phones still to test |
| Restaurant search | Added on 18 December 2026 with Amazon Location Service, after Shovn chose it. Zomato does not allow apps to be built on its server. 327 backend, 20 website and 12 browser tests pass, and the 12 browser tests also pass on the live site |
| Create page | Rebuilt as five steps on 18 December 2026: calendar, meal times, a budget slider for each person, and a table that fills as guests are added. 327 backend, 25 website and 13 browser tests pass |
| Sharing and menu | Added on 18 December 2026: a menu card where a tap edits a dish, a half-finished event that survives a reload, a WhatsApp button, a picture for shared links, and a copy of the order for the restaurant. 327 backend, 26 website and 14 browser tests pass |
| One question a screen | Added on 19 December 2026: the create page and the guest answer page ask one question a screen, with Next pinned to the bottom and the next question rising into place. Fits without scrolling on common phones and on a PC. Motion is off when the phone asks for reduced motion |
| Close the invite and split the bill | Added on 19 December 2026: "Lock answers" is now "Close the invite". A "Split the bill" page starts from the confirmed order, split by what each person ate. The organiser can change who shared each item, add items and enter the real total. Tax, service and discounts are shared in proportion. Nothing about the split is sent to the server |
| Read the bill photo, several bills, settle up | Added on 19 December 2026: the photo is read on the phone with Tesseract.js (files served by this site, not a CDN). Code picks out priced lines and the total; the organiser checks them. Tested on three real bills from Shovn: two read with the right total, the third was an order ticket with no prices and says so. The photo is turned grey, resized and made black and white first, and rows are rebuilt from where each piece of text sits, because the reader can split names and prices into separate columns. A second try reads it as one block when the first does not add up. About 6 seconds for the Pizza Hut bill with the browser slowed 4 times. Small or faded prices can be missed (the Pizza Hut combo printed as 118 without paise): a missed amount shown by a subtotal is added as its own line, and a warning shows when the total is far above the items. Each counter at a food court can be its own bill, with who paid; the page then says who pays whom |
| Drafts, reminders, calendar | Added on 19 December 2026: a half-finished event or guest answer now survives a refresh on phones too (kept in the browser for 3 days, cleared once saved). The organiser can send a WhatsApp reminder naming the guests who have not replied. Anyone can add an upcoming event to their calendar. 40 website and 15 browser tests pass |
| Shared restaurant menus | Added on 19 December 2026: a second DynamoDB table keeps menus by restaurant for 90 days, with a 10 minute copy in the Lambda's memory. A menu is saved when an event is created with a place and a menu, or read from a link by Gemini (URL context tool; Google Search grounding was ruled out because its terms forbid caching). The next organiser at the same restaurant is offered it. Zomato and Swiggy links are refused. The built-in sample menu is never shared. 30 Gemini reads a day for everyone. The live site runs with menu links switched off (`--menus off`) until the key is stored, so it never gives invented dishes. Gemini switched on (`--menus gemini`) on 18 December 2026 and checked on the live site with the marked sample menu at /sample-menu.txt: all 6 dishes and prices right, and the dish with no diet printed left for the organiser, in about 7 seconds. Few Indian restaurants publish a text menu on their own site, so most links will be photos or PDFs. Restaurant search now starts in Mangalore. Menus are matched by restaurant name and city, so branches share one. Seeded on 18 December 2026: KFC Mangaluru, read from KFC's own Hampankatta store page (40 dishes, the first 8 checked by hand against the page). Sizzler Ranch, Cherry Square, Brick House, Hao Hao and Hao Ming publish no menu of their own online, and La Pino'z has no Mangalore menu online, so they need a photo or a paste. "Take a photo of the menu" added the same day: the browser shrinks the photo or screenshot, Gemini reads it, pages of one restaurant on one day are joined, and the result is saved for the next organiser. Google Maps menu photos can only be used as a screenshot the organiser picks: Google's Maps terms forbid storing Places content, so the app does not fetch them. Requests to Gemini use `store: false`. 340 backend, 41 website and 16 browser tests pass |
| Own address | <https://whoscoming.shov.in> works, with two DNS records on Cloudflare. Both must stay "DNS only": with the proxy on, Cloudflare adds a tracking script that the site blocks |
| 5 Submission pack | README, `docs/EXPLAIN.md`, MIT licence, and drafts of `docs/WRITEUP.md` and `docs/VIDEO_SCRIPT.md` written. Pushed to GitHub with Shovn's approval. Still needed: video, submission |

## Blocked
- Bedrock model calls (see note). Not blocking the build.

## Run locally
- Backend, from `backend/`: `uv venv --python 3.13 .venv`, `uv pip install --python .venv -r requirements-dev.txt`, then `.venv/Scripts/python -m pytest` or `.venv/Scripts/python -m uvicorn app.main:app --port 8000`
- Website, from `frontend/`: `npm ci`, then `npm run dev`, `npm test`, `npm run build`
- Browser test, from `frontend/`: `npx playwright install chromium` once, then `npm run e2e`. It starts both servers. Screenshots go to `frontend/test-results/screens/`

## Waiting for Shovn
- Test on two real phones, one of them an iPhone if possible.
- Edit the writeup and script, film, and submit.

## Known and left alone
- If a second tab edits the menu and plans again, the first tab could confirm that newer plan within about 3 seconds without showing it first.
- Keyword notes misread some phrases, such as "no problem with egg". The guest checks the result before saving.
- The first request after a quiet spell takes about 2.3 seconds. Open the site once just before filming.
- Not tested yet: real iPhones, Safari, screen readers.

## Next command
- To update the live site: `AWS_CLI=<full path to aws.exe> python scripts/deploy.py --yes`. It runs the tests first and stops if one fails.
- To repeat the live browser test, from `frontend/`: `SITE_URL=<website address> VITE_API_URL=<API address> npm run e2e`.
- To remove everything from AWS: `python scripts/destroy.py --yes`. Ask Shovn first.
