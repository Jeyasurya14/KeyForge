# KeyForge

KeyForge is a production-focused API Key Management SaaS built with a Bun monorepo:

- Frontend: Next.js (App Router, TypeScript, Tailwind)
- Backend: Elysia + oRPC
- Auth: Better-Auth
- Database: PostgreSQL (Neon) + Drizzle ORM
- Cache/Rate limiting: Upstash Redis
- Billing: Razorpay
- AI docs: OpenAI

## Monorepo structure

```text
apps/
  web/                 Next.js dashboard
  server/              Elysia API + auth + webhook endpoints
packages/
  api/                 oRPC routers, services, integrations
  auth/                Better-Auth configuration
  db/                  Drizzle schema + migrations
  env/                 Runtime env validation (server/web)
  ui/                  Shared UI primitives
```

## Core capabilities

- Multi-workspace and multi-project model
- API key engine:
  - secure key generation (`kf_live_*`, `kf_test_*`)
  - SHA-256 hashed storage only
  - raw key shown once at create/rotate
  - revoke and rotate support
- Public verify API (`POST /v1/verify`)
  - key validation
  - Redis sliding-window rate limiting
  - usage log persistence
- AI docs generation for keys (background async queueing)
- Billing:
  - Razorpay checkout order creation
  - webhook signature verification
  - workspace plan upgrades
- Dashboard:
  - workspace/project selection
  - key management table
  - usage analytics chart
  - key detail page with AI docs

## Environment variables

### `apps/server/.env`

```bash
DATABASE_URL=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
CORS_ORIGIN=http://localhost:3001

UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

PUBLIC_VERIFY_WINDOW_SECONDS=60
PUBLIC_VERIFY_MAX_REQUESTS=60
```

### `apps/web/.env`

```bash
NEXT_PUBLIC_SERVER_URL=http://localhost:3000
NEXT_PUBLIC_RAZORPAY_KEY_ID=
```

## Local development

Install:

```bash
bun install
```

Generate migration SQL after schema updates:

```bash
bun run db:generate
```

Apply schema to database:

```bash
bun run db:migrate
```

Run apps:

```bash
bun run dev
```

- Web: `http://localhost:3001`
- Server: `http://localhost:3000`

## Validation commands

```bash
bun run check-types
bun x tsc --noEmit -p apps/web/tsconfig.json
bun run build
```

## Important endpoints

- Better-Auth: `http://localhost:3000/api/auth/*`
- oRPC: `http://localhost:3000/rpc/*`
- OpenAPI reference: `http://localhost:3000/api-reference`
- Public key verify: `POST http://localhost:3000/v1/verify`
- Razorpay webhook: `POST http://localhost:3000/v1/billing/razorpay/webhook`

## Deployment

### Backend (Railway)

1. Create a Railway service for `apps/server`.
2. Set all server env vars.
3. Ensure public URL is used in:
   - `BETTER_AUTH_URL`
   - `CORS_ORIGIN` (Vercel URL)
4. Deploy and run migrations (`bun run db:migrate`) against Neon.
5. Configure Razorpay webhook URL:
   - `https://<railway-domain>/v1/billing/razorpay/webhook`

### Frontend (Vercel)

1. Create a Vercel project pointing to `apps/web`.
2. Set:
   - `NEXT_PUBLIC_SERVER_URL` => Railway API URL
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID`
3. Deploy and verify login/dashboard flow.

## Security notes

- Raw API keys are never persisted in DB.
- All incoming API keys are hashed using SHA-256 for lookup.
- Webhook signatures are verified before processing.
- Workspace membership is enforced on protected operations.
