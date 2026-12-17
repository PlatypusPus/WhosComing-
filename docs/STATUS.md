# Status

Updated: 17 December 2026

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
| 4 Deploy | Waiting for Shovn to approve. Resource list and cost: `infra/README.md` |
| 5 Submission pack | README draft and `docs/EXPLAIN.md` written. Still needed: live link, licence, writeup, video script |

## Blocked
- Bedrock model calls (see note). Not blocking the build.

## Run locally
- Backend, from `backend/`: `uv venv --python 3.13 .venv`, `uv pip install --python .venv -r requirements-dev.txt`, then `.venv/Scripts/python -m pytest` or `.venv/Scripts/python -m uvicorn app.main:app --port 8000`
- Website, from `frontend/`: `npm ci`, then `npm run dev`, `npm test`, `npm run build`
- Browser test, from `frontend/`: `npx playwright install chromium` once, then `npm run e2e`. It starts both servers. Screenshots go to `frontend/test-results/screens/`

## Open decisions for Shovn
- Approve the first deployment.
- Licence for the public repository.
- Guest drawings: skin tone and hair come from the name, so real guests get arbitrary looks. Keep, or switch to neutral characters before filming.

## Known and left alone
- If a second tab edits the menu and plans again, the first tab could confirm that newer plan within about 3 seconds without showing it first.
- Keyword notes misread some phrases, such as "no problem with egg". The guest checks the result before saving.
- Not tested yet: real AWS, real iPhones, Safari, screen readers. Solver speed on Lambda is not measured.

## Next command
- After approval: `AWS_CLI=<full path to aws.exe> python scripts/deploy.py --yes`. Then repeat the browser test with `SITE_URL=<website address> npm run e2e -- flow` from `frontend/`, and test on two real phones.
