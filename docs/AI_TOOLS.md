# AI tools used

| Tool | Used for |
| --- | --- |
| Claude Code (Claude Opus 5.5) | Planning, code, tests, documents and review, directed by Shovn |
| Agent Toolkit for AWS | AWS guidance and the AWS connection used by Claude Code |
| Amazon Bedrock | Planned for reading food notes inside the app. Blocked on the current AWS plan, so keyword matching is used instead |
| Tesseract.js (Tesseract text recognition model, English data) | Inside the app, on the organiser's phone: turns a bill photo into text. Code then picks out the items and the total, and the organiser checks them. Nothing is sent to a server |
| Google Gemini API (gemini-3.5-flash-lite, URL context tool, paid key) | Inside the app: reads a restaurant menu page that the organiser links to and lists its dishes and printed prices. The organiser checks every dish. Only the link is sent. Off until the key is stored and the stack is deployed with `--menus gemini` |
