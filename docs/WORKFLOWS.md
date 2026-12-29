# Workflows and rules

## Staff onboarding
Register → PENDING → admin checks credentials → ACTIVE or REJECTED. Pending accounts cannot use any staff feature. Suspending an account revokes its refresh tokens and closes its live connections. Account status is also checked on every request, so an unexpired access token stops working at once.

New staff are emailed the decision. Admins are invited by another admin and choose a password through an emailed link. The first admin of an empty installation comes from two settings, which do nothing once an admin exists.

## Password and email links
- A link works once and only until it expires: one hour for a forgotten password, three days for an invitation or a confirmation. A newer link replaces an older one.
- Asking for a password link gives the same answer whether or not the account exists.
- Choosing a new password signs the account out everywhere.
- Staff are asked to confirm their email address. A reminder shows until they do, but does not block them. Patients are not asked.

## Finding a doctor
Search by specialty, doctor, branch or date. If the doctor is not at the chosen branch, show other sessions in the next 7 days, ordered by date, then distance from that branch.

## Booking
Patient or receptionist picks a session, not a serial. In one transaction the server:

1. Locks the session row (`SELECT ... FOR UPDATE`).
2. Returns the first result if this idempotency key was already used.
3. Checks that the session is still open.
4. Assigns the lowest free serial from 1 to capacity that is after the highest serial already called. If there is none, replies that the session is full.
5. Saves the appointment, audit entry and confirmation email, then commits.

Booking, cancelling a session and calling the next patient all take this same lock, so they run one at a time for each session and no retry loop is needed. The unique indexes stay as a second safeguard.

A cancelled serial can be booked again until the queue has passed it. After that it stays empty.

## Queue
`BOOKED → CHECKED_IN → IN_CONSULTATION → COMPLETED`, or `SKIPPED`, `NO_SHOW`, `CANCELLED`.

- Estimated wait = people ahead × today's average consultation time (slot length until three patients have been seen) + announced delay, plus the time until the session starts. People ahead includes booked patients who have not arrived yet. An announced delay ends when the next patient is called. Always labelled an estimate.
- "Call next" takes the checked-in patient with the lowest queue position. The position starts equal to the serial.
- A skipped patient can rejoin at the desk and is placed after the next two waiting patients. The serial does not change.
- Booking stops at the planned end, but the queue can run on if the doctor is late. A session nobody finished closes itself three hours after its planned end, and patients still waiting are marked as no-shows.
- Public screens show serial numbers only, no names.
- After a reconnect, the app fetches the current state again.

## Doctor cancels or changes a session
A change is either a **delay** (update the delay, email the patients, refresh the estimates) or a **cancellation plus a new session**. The time of a booked session is never edited.

To cancel:
1. In one transaction: lock the session row, cancel the session and its appointments, write the audit entry and queue the emails.
2. Each patient gets an email, with the same doctor's other dates and a booking link.
3. Reception sees who has no email or whose email failed, and phones them.
4. Finance or an admin refunds any payment. Payments are not moved between appointments.

The link requires login and checks availability again; it does not hold a slot.

## Lab
Reception creates the order at the desk by choosing the patient and tests, which also adds the invoice lines.

`ORDERED → SAMPLE_COLLECTED → PROCESSING → RESULT_ENTERED → APPROVED → DELIVERED`
Side paths: sample rejected → recollect; approver returns result → PROCESSING.

- Only allowed transitions are accepted, each written to the lab log.
- Two people editing: the second save is rejected (version mismatch) and must reload.
- Patients see results only when APPROVED. DELIVERED means the patient opened it online or reception recorded "handed over at desk" for a printed copy.
- A doctor can read the approved reports of a patient in their care: from check-in until 30 days after a session. Each view is recorded, and does not count as delivery.
- Admins manage the tests, prices and normal ranges. A test is switched off, never deleted. Each result keeps the ranges it was entered with.
- A correction creates a new version with a reason, approved again.

## Department logs
Built from the audit log, so nothing is recorded twice.

- Reception, laboratory and finance each see their own kinds of work, in their own branch.
- A doctor sees their own sessions at every branch.
- Records appear as people know them, such as `INV-9006` or "Serial #04". Patients appear by code, never by name, because the laboratory must not learn who they are.
- Admins see everything, with the values before and after each change.

## Notifications
| Trigger | When |
|---|---|
| Booking confirmed | Immediately |
| Appointment reminder | Morning of the day |
| Your turn is near | 2 patients ahead |
| Session changed or cancelled | Immediately |
| Report ready | On approval |
| Report reminder | 7 days later, once, only if not DELIVERED |

Fictional patients have no real inbox, so the demo uses a simulated sender and every message appears on the sent-emails page.

Emails carry no medical details, only a login link. Failures retry with increasing delay, then show as failed. Delivery is at-least-once, so a crash at the wrong moment could repeat an email.

## Finance
- Invoice lines come from appointments and lab tests.
- Partial payments leave a due balance. Balances are always calculated, never stored.
- When a visit is cancelled or the patient does not come, an unpaid invoice is closed. If a cancelled visit was paid, the amount shows as a refund to make.
- Discounts above 10% of the bill can only be applied by a department head or an admin.
- Only finance staff or an admin can issue refunds.
- Payments and refunds lock the invoice row first, then check the balance. A refund cannot exceed the amount paid, even when two are sent at once, and a payment cannot exceed the amount due.
- A repeated request with the same idempotency key returns the first result.
- Mistakes are fixed with a new entry, never by editing history.
- Reports: daily collection, dues, refunds, by branch.

## Reviews
Only after a COMPLETED visit, one per visit. Shown to everyone without the patient's name. Doctor performance shows rating with review count, patients seen, cancellations and delays.

## Security
- Every request checks account status, role **and** ownership: own records for patients, own sessions for doctors, assigned doctors for assistants, own branch for other staff.
- Reception can look up name, phone, date of birth and patient code across all branches. Appointments, lab work and bills stay within the staff member's own branch.
- Technicians see only what the test needs.
- Rate limits on login; no medical data in application logs.
- Viewing a report is recorded.

## Failure and recovery
- Multi-step changes are transactional.
- Database backups through the host. The README has the restore steps.
- Health check endpoint, and errors logged with a request ID.
