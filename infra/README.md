# What runs on AWS

Everything is in Sydney (`ap-southeast-2`), in two CloudFormation stacks. `template.yaml` is the app. `artifacts.yaml` is a bucket that must exist first.

| Resource | What it is for | Price in Sydney (US dollars) | Light use, a month |
| --- | --- | --- | --- |
| API Gateway HTTP API | Public address of the API, request limit, browser access rules | 1.29 per million requests | 0.15 |
| Lambda function | Runs the Python code, 1,769 MB | 0.20 per million requests, 0.0000166667 per GB-second | 0.37, or 0 within the free allowance |
| DynamoDB table | Events and answers, deleted after 30 days | 0.1425 per million reads, 0.71 per million writes, first 25 GB stored free | 0.05 |
| Second DynamoDB table | Restaurant menus shared between organisers, deleted after 90 days | same as above | under 0.01 |
| Parameter Store, one SecureString | The Gemini key, put there by hand | standard parameters are free | 0 |
| CloudWatch, two log groups | Function logs and API access logs, kept 7 days | 0.67 per GB written | 0.06 |
| Amplify app and branch | Hosts the website | 0.15 per GB served, 0.023 per GB stored | 0.01 |
| S3 bucket | Backend packages, deleted after 30 days | 0.025 per GB stored | under 0.01 |
| Bedrock, Nova Lite (off by default) | Reads food notes | 0.063 per million input tokens, 0.252 per million output | 0.03 |
| Amazon Location Service | Finds restaurants on the create page | 4.00 per 1,000 searches, the price for results that are saved | 0.16 |
| Google Gemini API (off by default, not AWS) | Reads a menu page the organiser links to | billed by Google to Shovn's paid key; the Flash-Lite price was not checked here | capped at 30 reads a day |
| Two permission sets (IAM) | The function's role, and a Bedrock policy only when it is on | free | 0 |

**Total: about 0.86 dollars a month, or 0.46 with Lambda's free allowance.** This is an estimate, not a bill.

## Where the numbers come from
- Prices: AWS Price List service, read on 17 December 2026. Tax is not included.
- Lambda free allowance (1 million requests and 400,000 GB-seconds a month): <https://aws.amazon.com/free/serverless/>.
- Restaurant search: price read on 18 December 2026. Light use assumes 40 searches a month. The app allows 100 a day for everyone together, so the most it can cost is 0.40 dollars a day, about 12 a month.
- "Light use" is an assumption: 20 events a month, each open on 10 phones for 30 minutes. Checking every 3 seconds makes 120,000 requests. Also assumed: 0.1 seconds and 3 read units for each request, 0.7 KB of logs for each request, 200 page loads of 0.3 MB, and 200 notes of 800 tokens in and 300 out. None of this has been measured yet.

Most of the cost is open pages checking for updates. The API accepts 20 requests a second in total, which slows a flood but does not cap the bill. The budget alert is the second guard.

## Own website address
`python scripts/deploy.py --yes --domain whoscoming.shov.in` connects the address. Later deployments remember it. The Amplify address keeps working. There is no extra charge for the address or its certificate.

Whoever runs the domain then adds two CNAME records, both shown by `aws amplify get-domain-association --app-id <id> --domain-name <address>`: one proves ownership, the other points the address at the website. On Cloudflare, set both to "DNS only". Keep both records, because the certificate is renewed with the first one.

An organiser's permission is saved in the browser for one address. So an event made on the Amplify address can only be organised there.

## Commands
These work without `make`. They need Python, uv, Node.js and the AWS command line. If `aws` is not on PATH, set `AWS_CLI` to its full path.

| Command | What it does |
| --- | --- |
| `python scripts/tasks.py validate` | Checks both templates |
| `python scripts/build_backend.py` | Builds the Lambda package |
| `python scripts/deploy.py` | Prints the plan. Add `--yes` to deploy |
| `python scripts/destroy.py` | Prints what it would delete. Add `--yes` to delete both stacks and all events |
