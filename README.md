# MedAxis

A platform for a multi-branch healthcare and diagnostic business. Patients know when and where they will be seen, staff share one set of records, and every important change can be traced.

> In development. All patients, doctors and reports are fictional.

| Document                                 | Contents                                           |
| ---------------------------------------- | -------------------------------------------------- |
| [Vision](docs/VISION.md)                 | Problems, users, scope and assumptions             |
| [Workflows and rules](docs/WORKFLOWS.md) | How booking, the queue, the lab and finance behave |
| [Database](docs/DATABASE.md)             | ERD and the rules the database enforces            |
| [Tech stack](docs/TECH_STACK.md)         | Choices, reasons and trade-offs                    |
| [Delivery plan](docs/DELIVERY_PLAN.md)   | Build order, tests and Git workflow                |

## Structure

```
backend    Express API, Prisma schema and migrations
frontend   React app
design     Stitch designs the screens are built from
docs       Planning documents
```

## Run it locally

You need Node.js 24.7 or newer and PostgreSQL 15 or newer.

1. Create two empty databases, `medaxis` and `medaxis_test`.
2. Install the packages: `npm install`
3. Copy `backend/.env.example` to `backend/.env`, then fill in the database addresses and `JWT_SECRET`.
4. Create the tables: `npm run db:migrate`
5. Start both apps: `npm run dev`

The web app runs at http://localhost:5173 and the API at http://localhost:4000.

## Demo accounts

Set `DEMO_DATA=true` in `backend/.env` to create fictional people when the API starts. Every account uses the password `MedAxis-demo-2026`.

| Role           | Email                         |
| -------------- | ----------------------------- |
| Admin          | `admin@medaxis.example`       |
| Doctor         | `nusrat@medaxis.example`      |
| Receptionist   | `reception@medaxis.example`   |
| Lab technician | `lab@medaxis.example`         |
| Pathologist    | `pathologist@medaxis.example` |
| Finance        | `finance@medaxis.example`     |
| Patient        | `patient@medaxis.example`     |

## Checks

| Command                | What it does                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `npm test`             | All tests. The API tests use the real `medaxis_test` database |
| `npm run lint`         | Code rules                                                    |
| `npm run typecheck`    | TypeScript                                                    |
| `npm run format:check` | Formatting                                                    |
| `npm run build`        | Production build                                              |

The API tests empty their database at the start of every run. They refuse to use one whose name does not end in `_test`.

## Deployment

- **Database:** Neon, which is hosted PostgreSQL. Use the pooled address for `DATABASE_URL` and the direct one for `DIRECT_DATABASE_URL`.
- **API:** Render, from `render.yaml`. Migrations run before the server starts.
- **Web:** Vercel, with `frontend` as the root directory. Set `VITE_SOCKET_URL` to the API address, because Vercel does not pass live connections on.

Both hosts deploy `main`. The free API host sleeps when idle, so the first visit can take up to a minute. The web app shows a message while it waits.
