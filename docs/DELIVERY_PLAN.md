# Delivery plan

**Deadline: Tuesday 29 December 2026, 4:00 PM Dhaka.** Aim to submit by 2:00 PM.

## Build order
The whole scope is being built. Each stage includes its API, screens, tests and seed data.

| Done | Stage | Cutoff |
|---|---|---|
| [ ] | 0. Repository, CI, database migrations, **first deploy of an empty app** | Mon 9:30 PM |
| [x] | 1. Auth, roles, approval, branches, audit log, first seed data | Mon 10:30 PM |
| [x] | 2. Schedules, booking, queue, concurrency tests | Mon 11:45 PM |
| [x] | 3. Cancellation, notifications, sent-emails page | Tue 12:30 AM |
| [x] | 4. Lab workflow | Tue 8:00 AM |
| [x] | 5. Finance | Tue 9:00 AM |
| [x] | 6. Dashboards, reviews | Tue 10:00 AM |
| [x] | 7. Docs, Google Doc, final check | Tue 1:00 PM |

Every stage ends deployed and working. Feature freeze Tuesday 10:00 AM. If a cutoff is missed, finish in this order after submission: reviews, then dashboard charts, then finance reports.

## Screens
The designs are in `design/stitch`. Missing screens are built in the same style from `medaxis_design_system.md`.

| Area | Designed | Still to design |
|---|---|---|
| Public | Landing, sign in, sign up | Full-screen waiting-room display |
| Patient | Doctor search, booking, overview, **live queue**, profile | My appointments, report view, bills, review form |
| Doctor | Today's queue, published sessions | New session form |
| Reception | Walk-in registration, rejoin, patients to phone | **Check-in and queue control**, patient lookup, new lab order, payment, report handover |
| Lab | Work list, approve and return | Result entry form, sample rejection |
| Finance | Invoices, dues, totals | Payment and refund forms, reports |
| Admin | Staff approval, branch totals, audit log | Branch management, charts, sent emails |

Every screen needs loading, empty and error states and must work on a phone.

## Tests that matter
- [x] 20 parallel bookings for 10 places: exactly 10 succeed, with 10 different serials
- [x] Booking while the session is being cancelled leaves no live appointment
- [x] A repeated booking or payment request returns the first result
- [x] Patient cannot read another patient's report or bill
- [x] Unapproved report hidden
- [x] Entry user cannot approve own result
- [x] Pending staff are blocked
- [x] A suspended account is refused while its access token is still valid
- [x] Reception sees basic patient details from another branch, but not its appointments, lab work or bills
- [x] Cancelling a session queues exactly one email per patient
- [x] Invalid lab stage change rejected
- [x] An outdated lab edit is rejected
- [x] Refund cannot exceed payments, including two sent at once
- [x] Reception cannot issue a refund

## Git
One short-lived branch per feature, such as `feat/booking`. Each feature follows the same steps:

1. Commit in small pieces as the work happens: database change, API and business rules with their tests, then the screen.
2. Run that feature's tests, then the full test suite, lint and type check. Try the screen in a browser.
3. Fix anything that fails. A feature with a failing test is not merged.
4. Push, wait for CI to pass, then merge into `main`. Keep the separate commits; do not squash them.

- Each commit covers one change and leaves the project working.
- Messages use `feat:`, `fix:`, `test:`, `docs:`, `refactor:` or `chore:` with the area, such as `feat(booking): lock session row when assigning a serial`.
- Commit times are never altered.
- `.env` files, keys and the original Stitch zip are never committed.

## Submission checklist
- [x] GitHub link (access checked from a logged-out browser)
- [ ] Live link
- [x] README: setup, environment variables, tests
- [x] Swagger or Postman docs
- [x] Demo login for every role
- [x] ERD
- [ ] Google Doc in your own words, link sharing on
- [ ] Name, phone, and the email you applied with
- [ ] Demo video (optional)

## Be ready to explain
Why a database constraint instead of a mutex; what happens when the email service is down; how one patient is kept from another's data; what you would change at 10 times the load.
