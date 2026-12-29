<div align="center">

# MedAxis

**One platform for a multi-branch healthcare and diagnostic business**

Patients know when they will be seen. Staff share one set of records. Every important change can be traced.

[![CI](https://github.com/iloveass7/MedAxis/actions/workflows/ci.yml/badge.svg)](https://github.com/iloveass7/MedAxis/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6)
![React](https://img.shields.io/badge/React-19-149eca)
![Node.js](https://img.shields.io/badge/Node.js-24-5fa04e)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-4169e1)

**[Live demo](https://med-axis-alpha.vercel.app)** · **[API documentation](https://medaxis-api-xmfy.onrender.com/api/docs/)** · [Demo accounts](#demo-accounts) · [Database](#database) · [Workflows](#workflows)

![A patient's first page: their numbers, activity, open chambers and a featured doctor](docs/images/patient.jpg)

</div>

> A demonstration project. All patients, doctors and reports are fictional. The free API server sleeps when idle, so the first visit can take up to a minute.

## Contents

[Features](#features) · [Demo accounts](#demo-accounts) · [Architecture](#architecture) · [Workflows](#workflows) · [Database](#database) · [Run it locally](#run-it-locally) · [Tests](#tests) · [Deployment](#deployment) · [Known limitations](#known-limitations)

## Features

| Problem                                      | How MedAxis solves it                                                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Two patients get the same slot               | Booking locks the session row, and the database itself refuses a second active serial                                            |
| Patients travel far and the doctor is not in | Search shows the doctor's other sessions in the next 7 days, sorted by day and by distance from the chosen branch                |
| Patients wait without knowing how long       | A live queue with people ahead and an estimated wait, and a waiting-room screen                                                  |
| Changes are not communicated                 | Emails for booking, the day of the visit, a turn that is near, delays and cancellations. A cancellation email offers other dates |
| Reports are not collected                    | Every stage is visible to the patient, with an email when the report is ready and one more after a week                          |
| Lab work is hard to follow                   | A work list by stage, sample rejection, a second person for approval, and versions for corrections                               |
| Finance is manual                            | Invoices, part payments, discounts, refunds, a daily collection report and a finance log                                         |
| Nobody knows who changed what                | An audit log that cannot be edited, and a log for each department                                                                |
| Anyone could claim to be a doctor            | Staff accounts wait for an admin. Doctors give a BMDC number, and doctors and lab staff upload a certificate                     |
| Management has no overview                   | A dashboard with daily operations, doctor performance and ratings, patient activity, lab speed and results by branch             |

### What each role can do

| Role               | Can do                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Patient**        | Find doctors, book, follow the queue, read approved reports, see bills, review a completed visit                     |
| **Doctor**         | Run their queue, publish sessions, announce delays, read approved reports of patients in their care                  |
| **Receptionist**   | Register walk-ins, check patients in, manage doctors' profiles and sessions, order lab tests, take payments          |
| **Lab technician** | Collect samples, enter results. Sees a patient code and age, never a name                                            |
| **Pathologist**    | Approve, return or correct results that someone else entered                                                         |
| **Finance**        | Payments, discounts, refunds and collection reports. Large discounts need the department head                        |
| **Admin**          | Approve staff, choose department heads, manage branches and lab tests, and see everything on the dashboard and audit |

### Screenshots

|                                                                              |                                                                         |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Admin dashboard** ![Admin dashboard](docs/images/dashboard.jpg)            | **Reception queue desk** ![Reception queue desk](docs/images/queue.jpg) |
| **Patient's live queue** ![Patient's live queue](docs/images/live-queue.jpg) | **Laboratory work list** ![Laboratory work list](docs/images/lab.jpg)   |
| **Invoices** ![Invoices](docs/images/finance.jpg)                            | **Home page** ![Home page](docs/images/home.jpg)                        |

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

The other branches have their own teams, such as `reception.gulshan@medaxis.example` and `lab.uttara@medaxis.example`.

### A short tour

1. Open two browsers. Sign in as the **patient** in one and the **receptionist** in the other.
2. As the patient, open **My appointments** and choose **Follow the queue**.
3. As the receptionist, open **Queue** and call the next patient. The patient's page changes by itself.
4. As the receptionist, open **Sessions** and cancel tomorrow's session. Look at **Patients to phone**, then sign in as the **admin** and read **Sent emails**.
5. As the **pathologist**, approve the waiting result. The patient can then open the report.
6. As the **lab technician**, open **Department log** to see each step, without the patient's name.

Dr. Nusrat's session runs from 8 AM to 11 PM, Dhaka time, so the queue can be tried for most of the day.

The demo site adds a fresh working day every day: new bookings, a moving queue, lab tests at every stage and a mix of paid and unpaid bills.

## Architecture

```mermaid
flowchart LR
  Browser["Browser<br/>React 19, Vite, Tailwind"]
  subgraph Vercel
    Web["Static web app<br/>and /api proxy"]
  end
  subgraph Render["Render: one Node.js server"]
    API["Express API<br/>roles, rules, audit"]
    Socket["Socket.IO<br/>'something changed' events"]
    Outbox["Email outbox worker<br/>retries with backoff"]
  end
  subgraph Neon
    DB[("PostgreSQL<br/>constraints, triggers, views")]
  end
  Mail["Email service<br/>simulated on the demo"]

  Browser -->|HTTPS| Web
  Web -->|/api| API
  Browser <-->|WebSocket| Socket
  API -->|Prisma| DB
  API --> Socket
  Outbox -->|claims emails| DB
  Outbox --> Mail
```

| Layer    | Choice                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------- |
| Frontend | React 19, React Router, TanStack Query, Tailwind CSS, Vite                                         |
| Backend  | Node.js 24, Express 5, Prisma, Zod, Socket.IO                                                      |
| Database | PostgreSQL                                                                                         |
| Sign-in  | Argon2id passwords, 15-minute JWT, rotating refresh token in a safe cookie                         |
| Quality  | TypeScript, ESLint, Prettier, Vitest, Supertest on a real database                                 |
| CI/CD    | GitHub Actions, then Render deploys the API only after the checks pass. Vercel deploys the web app |

The reasons and trade-offs are in [Tech stack](docs/TECH_STACK.md).

## Workflows

### From booking to visit

```mermaid
flowchart TD
  A([Patient searches for a doctor]) --> B{"Session at the chosen<br/>branch and date?"}
  B -->|Yes| D[Choose a session]
  B -->|No| C[Show other days and<br/>the nearest branches] --> D
  D --> E[Lock the session row]
  E --> F{"Open, with a free place,<br/>and not booked already?"}
  F -->|No| G[Refuse and explain why] --> D
  F -->|Yes| H[Give the next serial<br/>and create the invoice]
  H --> I[Email the confirmation]
  I --> J[Email a reminder<br/>on the day]
  J --> K[Reception checks the patient in]
  K --> L[Live queue shows people ahead<br/>and the estimated wait]
  L --> M[Email when at most<br/>two people are ahead]
  M --> N[Doctor calls the patient]
  N --> O([Visit completed: the patient can write a review])
```

### Two patients, one last place

```mermaid
sequenceDiagram
  participant A as Patient A
  participant B as Patient B
  participant API
  participant DB as PostgreSQL
  par At the same moment
    A->>API: Book this session
  and
    B->>API: Book this session
  end
  API->>DB: A: SELECT session FOR UPDATE
  Note over DB: The row is locked for A. B waits.
  API->>DB: A: insert serial 10, commit
  DB-->>A: Serial 10 is yours
  API->>DB: B: now reads the session
  DB-->>B: This session is full
  Note over DB: Unique indexes refuse a double serial<br/>even if the lock were ever missed.
```

### A doctor cancels

```mermaid
flowchart LR
  A([Doctor or assistant cancels<br/>and gives a reason]) --> B[Lock the session]
  B --> C[Cancel every open appointment]
  C --> D[Close unpaid invoices.<br/>Paid ones show a refund to make]
  C --> E{"Does the patient<br/>have an email?"}
  E -->|Yes| F[Email: sorry, here are the<br/>doctor's other dates and a link]
  E -->|No| G[Add to reception's<br/>Patients to phone list]
  F --> H([Patient books another date])
  G --> H
```

### Lab test

```mermaid
stateDiagram-v2
  [*] --> Ordered: reception
  Ordered --> SampleCollected: technician
  SampleCollected --> Processing: technician
  SampleCollected --> Ordered: sample rejected
  Processing --> Ordered: sample rejected
  Processing --> ResultEntered: technician
  ResultEntered --> Processing: pathologist returns it
  ResultEntered --> Approved: a different person approves
  Approved --> Delivered: opened online or handed over
  Approved --> Processing: correction, as a new version
  Delivered --> Processing: correction, as a new version
  Delivered --> [*]
  note right of Approved
    The patient gets an email now,
    and one more after 7 days
    if the report is not opened
  end note
```

### Staff accounts

```mermaid
flowchart LR
  A([Staff member signs up]) --> B[Doctor: BMDC number and certificate<br/>Lab staff: certificate]
  B --> C[Account is pending<br/>and cannot sign in]
  C --> D{"Admin checks<br/>the details"}
  D -->|Approve| E([Can sign in, limited to<br/>their role and branch])
  D -->|Reject, with a reason| F([Told by email])
  E --> G[Admin can suspend:<br/>works at once]
```

All rules, including failures and recovery, are in [Workflows and rules](docs/WORKFLOWS.md).

## Database

The main tables and how they connect:

```mermaid
erDiagram
  USER ||--o| STAFF_PROFILE : has
  USER ||--o| PATIENT : "may own"
  BRANCH ||--o{ STAFF_PROFILE : employs
  DEPARTMENT |o--o{ STAFF_PROFILE : groups
  STAFF_PROFILE ||--o| DOCTOR : "is"
  STAFF_PROFILE ||--o{ CREDENTIAL : submits
  DOCTOR ||--o{ SESSION : holds
  BRANCH ||--o{ SESSION : hosts
  SESSION ||--o{ APPOINTMENT : contains
  PATIENT ||--o{ APPOINTMENT : books
  APPOINTMENT ||--o| REVIEW : receives
  PATIENT ||--o{ LAB_ORDER : has
  LAB_ORDER ||--|{ LAB_ORDER_ITEM : contains
  LAB_TEST ||--o{ LAB_ORDER_ITEM : "ordered as"
  LAB_ORDER_ITEM ||--o{ LAB_RESULT : versions
  LAB_ORDER_ITEM ||--o{ LAB_EVENT : logs
  PATIENT ||--o{ INVOICE : billed
  INVOICE ||--|{ INVOICE_ITEM : lists
  INVOICE ||--o{ PAYMENT : settles
  PATIENT |o--o{ NOTIFICATION : receives
  USER ||--o{ AUDIT_LOG : acts
```

<details>
<summary><b>Full ERD with every column</b></summary>

```mermaid
erDiagram
  USER ||--o| STAFF_PROFILE : has
  USER ||--o| PATIENT : "may own"
  USER ||--o{ REFRESH_TOKEN : has
  USER ||--o{ ACCOUNT_TOKEN : has
  USER |o--o{ NOTIFICATION : receives
  BRANCH ||--o{ STAFF_PROFILE : employs
  DEPARTMENT |o--o{ STAFF_PROFILE : groups
  STAFF_PROFILE ||--o| DOCTOR : "is"
  STAFF_PROFILE ||--o{ CREDENTIAL : submits
  STAFF_PROFILE ||--o{ DOCTOR_ASSISTANT : assists
  DOCTOR ||--o{ DOCTOR_ASSISTANT : "assisted by"
  DOCTOR ||--o{ SESSION : holds
  BRANCH ||--o{ SESSION : hosts
  SESSION ||--o{ APPOINTMENT : contains
  PATIENT ||--o{ APPOINTMENT : books
  APPOINTMENT ||--o| REVIEW : receives
  PATIENT ||--o{ LAB_ORDER : has
  BRANCH ||--o{ LAB_ORDER : takes
  LAB_ORDER ||--|{ LAB_ORDER_ITEM : contains
  LAB_TEST ||--o{ LAB_ORDER_ITEM : "ordered as"
  LAB_ORDER_ITEM ||--o{ SAMPLE : needs
  LAB_ORDER_ITEM ||--o{ LAB_RESULT : versions
  LAB_ORDER_ITEM ||--o{ LAB_EVENT : logs
  PATIENT ||--o{ INVOICE : billed
  BRANCH ||--o{ INVOICE : issues
  INVOICE ||--|{ INVOICE_ITEM : lists
  INVOICE ||--o{ PAYMENT : settles
  USER ||--o{ AUDIT_LOG : acts
  PATIENT |o--o{ NOTIFICATION : receives
  SESSION |o--o{ NOTIFICATION : triggers

  USER {
    uuid id PK
    string email UK
    string password_hash
    string role
    string status "PENDING ACTIVE REJECTED SUSPENDED"
    timestamptz email_confirmed_at
  }
  STAFF_PROFILE {
    uuid id PK
    uuid user_id FK
    string name
    string phone
    uuid branch_id FK "nullable for doctors and admins"
    uuid department_id FK "nullable"
    boolean is_dept_head
  }
  PATIENT {
    uuid id PK
    uuid user_id FK "nullable"
    string patient_code UK
    string name
    string phone
    date date_of_birth
    string email "nullable"
    string gender
    string blood_group
    string address
    string emergency_contact
    string[] allergies
    string chronic_conditions
    string medications
  }
  DEPARTMENT {
    uuid id PK
    string name UK
  }
  BRANCH {
    uuid id PK
    string name
    float latitude
    float longitude
  }
  DOCTOR {
    uuid id PK
    uuid staff_id FK
    string bmdc_number UK
    string specialty
    string about
    int fee_paisa
  }
  CREDENTIAL {
    uuid id PK
    uuid staff_id FK
    string file_name
    string mime_type
    bytes file
    string status
    uuid reviewed_by FK
  }
  DOCTOR_ASSISTANT {
    uuid doctor_id FK
    uuid staff_id FK
  }
  SESSION {
    uuid id PK
    uuid doctor_id FK
    uuid branch_id FK
    string room
    timestamptz starts_at
    timestamptz ends_at
    int slot_minutes
    int capacity
    int delay_minutes
    string status
  }
  APPOINTMENT {
    uuid id PK
    uuid session_id FK
    uuid patient_id FK
    int serial_no
    decimal queue_position "starts as serial_no"
    string status
    string idempotency_key UK
    timestamptz checked_in_at
    timestamptz called_at
    timestamptz finished_at
  }
  REVIEW {
    uuid id PK
    uuid appointment_id FK,UK
    int rating
    string comment
  }
  LAB_TEST {
    uuid id PK
    string name UK
    int price_paisa
    jsonb fields "units and normal ranges"
    boolean is_active
  }
  LAB_ORDER {
    uuid id PK
    uuid patient_id FK
    uuid branch_id FK
    uuid created_by FK "receptionist"
    string idempotency_key UK
  }
  LAB_ORDER_ITEM {
    uuid id PK
    uuid order_id FK
    uuid test_id FK
    string stage
    int version "optimistic lock"
    timestamptz report_opened_at
    timestamptz handed_over_at
    uuid handed_over_by FK "nullable"
  }
  SAMPLE {
    uuid id PK
    uuid item_id FK
    string barcode UK
    string status
    string rejection_reason
  }
  LAB_RESULT {
    uuid id PK
    uuid item_id FK
    int version
    jsonb values
    jsonb fields "units and ranges when entered"
    uuid entered_by FK
    uuid approved_by FK "nullable"
    timestamptz approved_at
    string correction_reason
  }
  LAB_EVENT {
    uuid id PK
    uuid item_id FK
    string from_stage
    string to_stage
    uuid actor_id FK
    string reason
  }
  INVOICE {
    uuid id PK
    string number UK
    uuid patient_id FK
    uuid branch_id FK
    int discount_paisa
    uuid discount_approved_by FK
    string status
  }
  INVOICE_ITEM {
    uuid id PK
    uuid invoice_id FK
    uuid appointment_id FK "nullable"
    uuid lab_item_id FK "nullable"
    int amount_paisa
  }
  PAYMENT {
    uuid id PK
    uuid invoice_id FK
    string type "PAYMENT or REFUND"
    int amount_paisa
    string reason
    string idempotency_key UK
    uuid recorded_by FK
  }
  ACCOUNT_TOKEN {
    uuid id PK
    uuid user_id FK
    string purpose "SET_PASSWORD CONFIRM_EMAIL"
    string token_hash UK
    timestamptz expires_at
    timestamptz used_at
  }
  REFRESH_TOKEN {
    uuid id PK
    string token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
  }
  NOTIFICATION {
    uuid id PK
    uuid patient_id FK "patient or user, never both"
    uuid user_id FK
    uuid session_id FK "nullable"
    uuid branch_id FK "nullable"
    string dedupe_key UK
    string type
    string recipient
    string subject
    string body
    string status "PENDING SENT FAILED NO_EMAIL"
    int attempts
    string last_error
    timestamptz sent_at
    timestamptz phoned_at
    uuid phoned_by FK "nullable"
    timestamptz send_after
  }
  AUDIT_LOG {
    uuid id PK
    uuid actor_id FK "empty for background jobs"
    uuid branch_id FK "nullable"
    string action
    string entity
    uuid entity_id
    jsonb before
    jsonb after
    string reason
    timestamptz created_at
  }
```

</details>

The database protects the most important rules itself, so a bug in the code cannot break them:

- One patient for each serial, and one booking for each patient in a session (partial unique indexes)
- A doctor cannot be in two places at once (exclusion constraint)
- The person who approves a result is never the one who entered it (check)
- Audit, lab log and payment rows can be added but never changed or deleted (triggers)

The complete list is in [Database](docs/DATABASE.md).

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
- Staff who have not confirmed their email address see a reminder but are not blocked. Patients are not asked.
- A walk-in patient who later creates an account gets a second record.
- Payments are recorded at the counter. There is no payment gateway.
- The API runs as one server. Several would need a Socket.IO adapter and shared rate limits.

## More documents

[Vision](docs/VISION.md) · [Workflows and rules](docs/WORKFLOWS.md) · [Database](docs/DATABASE.md) · [Tech stack](docs/TECH_STACK.md) · [Delivery plan](docs/DELIVERY_PLAN.md)
