# backEnd-GEO

Independent Next.js + TypeScript API service for GEO Pulse. It runs on port
`3001`, stores business data in MySQL, and sends long-running work to a
BullMQ worker backed by Redis.

## Local setup

1. Start the Windows `MySQL` service and a Redis 6+ instance.
2. Run `database/init.sql` in Navicat for a new database.
3. Copy `.env.example` to `.env` and replace the database password.
4. Install dependencies with `pnpm install`.
5. Apply committed migrations with `pnpm db:migrate`.
6. Start the API with `pnpm dev`.
7. In another terminal, start the worker with `pnpm worker:dev`.

The health endpoint is `http://localhost:3001/api/health`.

## Doubao API

The collection worker includes a Volcengine Ark adapter for Doubao. Configure
these values in `.env` before starting the worker:

```dotenv
DOUBAO_API_KEY="your-volcengine-ark-api-key"
DOUBAO_API_BASE_URL="https://ark.cn-beijing.volces.com/api/v3"
DOUBAO_MODEL="doubao-seed-2-1-turbo-260628"
DOUBAO_MAX_OUTPUT_TOKENS="1200"
DOUBAO_TIMEOUT_MS="180000"
```

`ARK_API_KEY` is accepted as an alternative to `DOUBAO_API_KEY`. Keep the key
only in `.env`; never expose it through a `NEXT_PUBLIC_` variable.
The adapter uses Ark's `/responses` endpoint. Automatic Doubao monitoring sends
each prompt as a standalone request with the public `web_search` tool, one
keyword, and at most one tool call. It does not send prior response IDs,
conversation history, account identifiers, or brand profile facts. Provider
usage metadata and URL citations are stored with the raw answer.

## DeepSeek API

Automatic DeepSeek monitoring uses the official Responses API and its
server-side web_search tool. Search is forced for monitoring requests, while
direct content-generation requests continue to use Chat Completions without
search. The exact monitoring prompt returned to the frontend is sent as the
Responses API input without an additional application system message.

Set DEEPSEEK_SEARCH_MODEL separately from DEEPSEEK_MODEL. The default is
deepseek-v4-flash because the official Responses API documentation currently
lists it as the supported model. URL citations returned in output annotations
are stored with the answer.

Official references:

- https://api-docs.deepseek.com/guides/responses_api
- https://api-docs.deepseek.com/api/create-response

## Kimi API

Automatic Kimi monitoring uses `kimi-k3` and Moonshot's recommended Formula
API tool channel. Configure these values before starting the worker:

```dotenv
MOONSHOT_API_KEY="your-moonshot-api-key"
KIMI_API_BASE_URL="https://api.moonshot.cn/v1"
KIMI_MODEL="kimi-k3"
KIMI_SEARCH_FORMULA="moonshot/web-search:latest"
```

`KIMI_API_KEY` is accepted as an alternative to `MOONSHOT_API_KEY`. The worker
loads the `moonshot/web-search:latest` tool definition, forces the first tool
call, executes the Formula fiber, and returns the tool result to Kimi until a
final answer is produced. Each API request sends the exact monitoring prompt
shown by the frontend's copy button as the only initial message. It does not
add account history, brand profile facts, or a separate system prompt.

Official references:

- https://platform.kimi.com/docs/guide/use-official-tools
- https://platform.kimi.com/docs/guide/use-tool-choice
- https://platform.kimi.com/docs/api/chat

## Authentication

The API provides register, login, current-user, and logout endpoints under
`/api/auth`. Passwords are stored as bcrypt hashes and sessions use revocable
HttpOnly cookies. Audit and project data are isolated by user.

## Background jobs

Queue payloads are validated with Zod. Platform adapters run only in the
worker; the browser and Next.js route handlers never hold platform keys or run
full detection batches. Until an official adapter is registered, detection
tasks use the manual collection path rather than generating simulated answers.
