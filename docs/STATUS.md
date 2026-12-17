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
| 20 US dollar budget alert | Waiting for Shovn's email address |

Bedrock note: Nova Lite in Sydney is only offered through cross-region inference profiles. Every model, including ones that run directly in Sydney, is refused, so it looks like an account-level block on the Free plan, not a model choice. The app uses the keyword fallback (handover section 6.3). Check later whether the Free plan supported services list includes Bedrock. Do not upgrade the plan.

## Done
- Repository started with `.gitignore`.
- `CLAUDE.md` with project rules and AWS starter rules (help level MEDIUM).

## In progress
- Section 3: only the budget alert is left (needs email). Do it at the start of the next session if Shovn has given the address.

## Blocked
- Bedrock model calls (see note). Not blocking the build.

## Next command
- If the toolkit is set up and Claude Code was restarted: begin Phase 0 (foundation), then Phases 1 to 3, then stop before deploying.
