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
| 1 Parallel build | In progress. Merged: A resolver, B order planner, C API, E AWS templates and scripts. 301 backend tests pass. Still building: D website |
| 2 Join up | Not started |
| 3 Independent review | Not started. Stop before deploying |
| 4 Deploy | Needs Shovn's approval |
| 5 Submission pack | Not started |

## Blocked
- Bedrock model calls (see note). Not blocking the build.

## Run locally
- Backend, from `backend/`: `uv venv --python 3.13 .venv`, `uv pip install --python .venv -r requirements-dev.txt`, then `.venv/Scripts/python -m pytest` or `.venv/Scripts/python -m uvicorn app.main:app --port 8000`
- Website, from `frontend/`: `npm ci`, then `npm run dev`, `npm test`, `npm run build`

## Next command
- `git worktree list` and `git branch` show the Phase 1 branches. Read each change, merge one at a time, and run all tests after each merge.
