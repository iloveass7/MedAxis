# Tech stack

| Layer | Choice | Why | Limitation / trade-off |
|---|---|---|---|
| Language | TypeScript | Catches mistakes across both apps | Some setup |
| Frontend | React + Vite, React Router, TanStack Query, Tailwind | Fast to build, good data caching | No server rendering; not needed behind a login |
| UI design | Google Stitch export in `design/stitch` (HTML, screenshots, design system) | Designs already exist, so screens are built from them | Desktop only; generated markup must be split into components, made to work on phones and checked for accessibility |
| Backend | Node.js + Express | Small and familiar | We must enforce our own structure |
| Database | PostgreSQL | Transactions, row locks, partial indexes, exclusion constraints | Must run on UTC, which a migration sets |
| ORM | Prisma | Typed queries and migrations | Partial indexes and some constraints need raw SQL in migrations |
| Validation | Zod | One schema per request, checked on the server | - |
| Auth | Short-lived JWT + rotating refresh token in httpOnly cookie, Argon2id hashing built into Node | Sessions can be revoked | More work than plain JWT |
| Real time | Socket.IO | Reconnects automatically, rooms per session | Needs a long-running server; several instances would need an adapter |
| Background jobs | Timer in the API + outbox table | No Redis to host. Rows are claimed with `SKIP LOCKED`, so several servers can share the work | Not suited to high volume |
| Email | Provider with an HTTP API (e.g. Brevo) | Works where SMTP is blocked | The demo uses a simulated sender, so real delivery has not been tried |
| Tests | Vitest + Supertest on a real Postgres | Concurrency cannot be tested with mocks | Slower |
| API docs | OpenAPI / Swagger UI | Required by the brief | Written by hand. A test fails if a route is missing or a role rule is not enforced |
| CI/CD | GitHub Actions | Lint, type check, test, build, then deploy from main | - |
| Hosting | Vercel (web), Render (API), Neon (managed PostgreSQL) | Free tiers | API may sleep when idle, delaying jobs |

## Architecture
```mermaid
flowchart LR
  W[React app] -->|REST| A[Express API]
  W <-->|Socket.IO| A
  A --> D[(PostgreSQL)]
  J[Job runner] --> D
  J --> E[Email service]
```
The job runner lives in the API process for now.

## Folder structure (one repository)
```
frontend/src/{features,components,lib}
backend/src/modules/{auth,staff,patients,branches,doctors,sessions,booking,queue,lab,billing,notifications,reviews,dashboard,audit}
backend/prisma/
docs/
.github/workflows/
```
Each API module: `routes` (HTTP) → `service` (business rules) → Prisma (data).

## At ten times the load
1. Run several API servers, with the Socket.IO Redis adapter and shared rate limits. Bookings stay correct, because the lock is in the database.
2. Move the job runner to its own process.
3. Read the dashboard from a summary table instead of counting records each time.
4. Move certificates from the database to object storage.

## Deployment notes
- The free API host may be asleep when a reviewer opens the link. The web app shows a "starting the server" message and retries, and the README mentions the delay.
- Proxy `/api` through the web host so the refresh cookie is same-site. The socket connects to the API directly with the access token.
- Socket messages say only that something changed. The page then asks the API, which checks access as usual.
- Free hosts may wipe local disk, so certificates are stored in the database (size limit 2 MB, type checked).
- Jobs catch up on start: they read what is due from the database, so a sleeping server delays messages without losing them.
- Secrets come from environment variables. Commit `.env.example`, never `.env`.
