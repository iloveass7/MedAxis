# MedAxis

A platform for a multi-branch healthcare and diagnostic business. Patients know when and where they will be seen, staff share one set of records, and every important change can be traced.

> A demonstration project. All patients, doctors and reports are fictional.

## What it does

| Problem in the brief                     | How MedAxis handles it                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Two patients get the same slot           | Booking locks the session, and the database refuses a second active serial                     |
| Patients wait without knowing            | A live queue page with people ahead and an estimated wait, and a waiting-room screen           |
| Schedule changes are not communicated    | Cancelling or delaying a session emails every patient. Reception gets a list of those to phone |
| Reports are not collected                | Stage tracking, an email when a report is ready, online access and a reminder                  |
| Samples and approvals are hard to follow | A lab work list, a second person for approval, and versions for corrections                    |
| Nobody knows who changed what            | An audit log that cannot be edited: who, what, when and why                                    |
| Finance is manual                        | Invoices, part payments, discounts, refunds and a daily report                                 |
| Patients register again at each branch   | One record, found from every reception desk                                                    |
| Management has no overview               | A dashboard for all branches                                                                   |

## Documents

| Document                                 | Contents                                           |
| ---------------------------------------- | -------------------------------------------------- |
| [Vision](docs/VISION.md)                 | Problems, users, scope and assumptions             |
| [Workflows and rules](docs/WORKFLOWS.md) | How booking, the queue, the lab and finance behave |
| [Database](docs/DATABASE.md)             | ERD and the rules the database enforces            |
| [Tech stack](docs/TECH_STACK.md)         | Choices, reasons and trade-offs                    |
| [Delivery plan](docs/DELIVERY_PLAN.md)   | Build order, tests and Git workflow                |
| API documentation                        | Swagger UI at `/api/docs`, and `/api/openapi.json` |

## Demo accounts

Every account uses the password `MedAxis-demo-2026`.

| Role           | Email                         |
| -------------- | ----------------------------- |
| Admin          | `admin@medaxis.example`       |
| Doctor         | `nusrat@medaxis.example`      |
| Receptionist   | `reception@medaxis.example`   |
| Lab technician | `lab@medaxis.example`         |
| Pathologist    | `pathologist@medaxis.example` |
| Finance        | `finance@medaxis.example`     |
| Patient        | `patient@medaxis.example`     |

### A short tour

1. Open two browsers. Sign in as the **patient** in one and the **receptionist** in the other.
2. As the patient, open **My appointments** and choose **Follow the queue**.
3. As the receptionist, open **Queue** and call the next patient. The patient's page changes by itself.
4. As the receptionist, open **Sessions** and cancel tomorrow's session. Look at **Patients to phone**, then sign in as the **admin** and read **Sent emails**.
5. As the **pathologist**, approve the waiting result. The patient can then open the report.
6. As the **lab technician**, open **Department log** to see each step, without the patient's name.

Dr. Nusrat's session runs from 8 AM to 11 PM, Dhaka time, so the queue can be tried for most of the day.

## Run it locally

You need Node.js 24.7 or newer and PostgreSQL 15 or newer.

1. Create two empty databases, `medaxis` and `medaxis_test`. Your database user must own them.
2. Install the packages: `npm install`
3. Copy `backend/.env.example` to `backend/.env` and fill it in (see below).
4. Create the tables: `npm run db:migrate`
5. Start both apps: `npm run dev`

The web app runs at http://localhost:5173, the API at http://localhost:4000, and the API documentation at http://localhost:5173/api/docs.

### Settings

| Name                                            | Needed                        | Meaning                                                                             |
| ----------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------- |
| `DATABASE_URL`                                  | Yes                           | PostgreSQL address used by the API                                                  |
| `JWT_SECRET`                                    | Yes                           | At least 32 random characters. Signs access tokens                                  |
| `TEST_DATABASE_URL`                             | For tests                     | Must end in `_test`. It is emptied at the start of every run                        |
| `DIRECT_DATABASE_URL`                           | With a pooler                 | Address without a pooler, for migrations                                            |
| `WEB_ORIGIN`                                    | In production                 | Address of the web app, for live connections and email links                        |
| `DEMO_DATA`                                     | No                            | `true` creates the demo people, sessions and history                                |
| `TRUST_PROXY_HOPS`                              | In production                 | Proxies in front of the API, used to find a visitor's address                       |
| `EMAIL_MODE`                                    | No                            | `simulated` (default) or `brevo`, which also needs `BREVO_API_KEY` and `EMAIL_FROM` |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | First start without demo data | Creates the first admin when there is none. Remove them afterwards                  |
| `PORT`, `LOG_LEVEL`                             | No                            | Default to `4000` and `info`                                                        |

The web app has one setting, `VITE_SOCKET_URL`: the API address for live connections in production.

## Tests

| Command                                   | What it does                                            |
| ----------------------------------------- | ------------------------------------------------------- |
| `npm test`                                | All tests. The API tests use a real PostgreSQL database |
| `npm test -w @medaxis/backend -- booking` | One file                                                |
| `npm run lint`                            | Code rules                                              |
| `npm run typecheck`                       | TypeScript                                              |
| `npm run format:check`                    | Formatting                                              |
| `npm run build`                           | Production build                                        |

The tests concentrate on what must not go wrong: 20 patients booking 10 places at once, booking during a cancellation, two refunds sent together, repeated requests, results that are not approved, and every restricted route tried by every role.

On Windows, a test process sometimes stops with "Worker exited unexpectedly" and code 3221226505. The cause is not known. It has not happened on Linux, where the checks run on GitHub. Run the named file again.

## Structure

```
backend/src/modules   One folder for each area: routes (HTTP), then service (rules)
backend/src/docs      API documentation
backend/src/seed      Demo data
backend/prisma        Schema and migrations
backend/tests         API and database tests
frontend/src/features Screens, by area
frontend/src/lib      API client, sign-in, live updates
design                Stitch designs the screens are built from
docs                  Project documents
```

## Deployment

1. **Neon** (PostgreSQL): create a project and copy its pooled and direct addresses.
2. **Render** (API): create a Blueprint from this repository. `render.yaml` holds the settings. Enter `DATABASE_URL` (pooled), `DIRECT_DATABASE_URL` (direct) and `WEB_ORIGIN`. Migrations run before the server starts.
3. **Vercel** (web): import the repository with `frontend` as the root directory. Set `VITE_SOCKET_URL` to the API address, such as `https://medaxis-api-xmfy.onrender.com`.
4. If Render gave the API another address, change it in `frontend/vercel.json`.
5. Set `WEB_ORIGIN` on Render to the Vercel address.

Render deploys `main` only after the GitHub checks pass. The free API host sleeps when idle, so the first visit can take up to a minute. The web app shows a message while it waits.

### A real site, without demo data

Set `DEMO_DATA` to `false` on an empty database, and set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (at least 12 characters). Sign in, remove both settings, then add branches, lab tests and staff. Other admins are invited by email from the **Staff** page, so real email must be set up first.

On a demo site, the **Sent emails** page stands in for everyone's inbox, including password links. With real email, those links are hidden from admins.

### Backup and restore

Neon can restore a project to an earlier moment from its **Restore** page, within the plan's history period. For a copy of your own:

```
pg_dump --format=custom --file=medaxis.dump "<direct database address>"
pg_restore --clean --if-exists --no-owner --dbname="<direct database address>" medaxis.dump
```

`pg_restore --clean` replaces what is in the target database, so restore into an empty one first and check it. The time zone setting belongs to the database, not the dump. In a new database, run `ALTER DATABASE <name> SET timezone TO 'UTC';`. The API refuses to start without it.

## Known limitations

- Emails are simulated. The admin's **Sent emails** page shows every message.
- Someone who has not confirmed their email address sees a reminder but is not blocked.
- A walk-in patient who later creates an account gets a second record.
- Payments are recorded at the counter. There is no payment gateway.
- The API runs as one server. Several would need a Socket.IO adapter and shared rate limits.
