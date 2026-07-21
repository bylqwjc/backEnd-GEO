# backEnd-GEO

Independent Next.js + TypeScript API service for GEO Pulse. It runs on port
`3001` and stores application data in the local MariaDB server.

## Local setup

1. Start the Windows `MariaDB` service.
2. Run `database/init.sql` in Navicat.
3. Copy `.env.example` to `.env` and replace `YOUR_URL_ENCODED_PASSWORD`.
4. Install dependencies with `pnpm install`.
5. Create the tables with `pnpm db:push`.
6. Start the API with `pnpm dev`.

The health endpoint is `http://localhost:3001/api/health`.
