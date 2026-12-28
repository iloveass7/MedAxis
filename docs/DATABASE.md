# Database

## ERD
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

## Rules enforced by the database
| Rule | How |
|---|---|
| One patient per serial | Unique `(session_id, serial_no)` where status is not CANCELLED |
| No duplicate booking by one patient | Unique `(session_id, patient_id)` where status is not CANCELLED |
| Doctor not in two places | Exclusion constraint on `(doctor_id, time range)` for active sessions (`btree_gist`) |
| Approver differs from result entry | Check `approved_by <> entered_by` |
| Result history kept | Unique `(item_id, version)`; a trigger lets a result be approved once and blocks every other change |
| No duplicate notification | Unique `dedupe_key` |
| Audit log, lab log and payments are append-only | No update or delete (trigger) |
| Sensible values | Checks: positive capacity and payments, no negative prices, session ends after it starts, rating 1 to 5 |

## Rules enforced with a row lock
These depend on several rows, so the service locks the parent row (`SELECT ... FOR UPDATE`) before checking.

| Rule | Row locked |
|---|---|
| Bookings never exceed capacity | `SESSION` |
| No booking in a cancelled session | `SESSION`, by both booking and cancelling |
| Two desks cannot call the same patient | `SESSION` |
| Refunds never exceed the amount paid; payments never exceed the amount due | `INVOICE` |

## Conventions
- Times stored as `timestamptz` (UTC), shown in Asia/Dhaka. A migration sets the database to UTC, because Prisma sends times without a zone. The API refuses to start if the database uses another one.
- Money stored as integer paisa. The `invoice_balances` view calculates every balance from items, discount and payments, so no stored total can go stale.
- Phone is not unique. At the desk, reception searches by phone, name and date of birth before creating a record. Accounts are never linked to an existing record automatically.
