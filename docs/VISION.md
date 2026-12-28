# Vision: Healthcare and Diagnostic Center Platform

## The goal
One system for a multi-branch business where patients know when and where they will be seen, staff share one accurate set of records, and every important change can be traced.

Related: [Tech stack](TECH_STACK.md) · [Database](DATABASE.md) · [Workflows and rules](WORKFLOWS.md) · [Delivery plan](DELIVERY_PLAN.md)

## Problems we are solving
| Problem | Our answer |
|---|---|
| Two patients get the same slot | Database-enforced booking |
| Patients travel and find no doctor | Live availability, with nearby branches and coming days |
| Patients keep asking for their serial | Live queue with estimated wait |
| Schedule changes are not communicated | Automatic email with alternatives and a booking link |
| Patients keep asking about reports | Stage tracking, email when ready, online access |
| Lab cannot track samples | Lab dashboard and activity log |
| Edits cannot be traced | Audit log: who, what, when, why |
| Finance is manual | Invoices, payments, dues, refunds, reports |
| Patients re-register at each branch | One patient record for all branches, found from any reception desk |
| Management has no overview | Admin dashboard, per branch |
| Privacy risk | Server-side authorization |

## Users
| Role | Can do |
|---|---|
| Patient | Find doctors, book, cancel, watch queue, see own approved reports and bills, review a completed visit |
| Doctor | Publish availability, cancel a session, see own queue and patients, read the approved reports of patients in their care |
| Receptionist / assistant | Manage assigned doctors' profiles and schedules, register walk-ins and phone patients, look up basic patient details across branches, create lab orders, run the queue, take payments, hand over printed reports |
| Lab technician | Collect samples, update stages, enter results |
| Report approver (pathologist) | Approve or return results |
| Finance staff | Invoices, payments, refunds, financial log and reports |
| Admin | Approve staff, invite other admins, manage lab tests and prices, manage branches, see all dashboards and the audit log |

- **Department head** is a permission on a staff account, not a role. Each non-doctor department (reception, lab, finance) has one per branch, who coordinates staff and can apply large discounts. Only finance staff or an admin can issue refunds.
- Patients sign up directly. **Every other account stays inactive until an admin approves it.**
- Doctors give a BMDC registration number and certificate. Technical staff give a certificate. An admin checks these by hand.

## Features
Everything below is in scope. The groups set the build order.

### Build first
1. Roles, admin approval, branches, audit log
2. Doctor schedules, booking with no double-booking, walk-ins
3. Live queue: serial, people ahead, estimated wait; call next, skip, no-show, running late
4. Cancellation handling and email notifications
5. Lab workflow from order to approved report
6. Authorization on every request
7. Sent-emails page for reviewers, because fictional patients have no real inbox

### Build second
8. Finance: fees, discounts, partial payments, dues, refunds, ledger
9. Admin dashboard: daily operations, patient activity, branch performance, department results, doctor performance

### Build third
10. Doctor reviews

## Out of scope
Real payment gateway, SMS, video consultation, prescriptions, pharmacy, insurance, map-based directions, linking a walk-in record to an account created later (known limitation: that patient has two records).

## Assumptions
- All data is fictional. Currency is BDT, time zone Asia/Dhaka.
- A doctor may sit at several branches, never two at the same time.
- Each session has numbered serials with an expected time. Patients pick a session and the server assigns the serial.
- Payment is recorded at the counter.
- A walk-in patient may have no login or email.
- Family members may share one phone number.

## Success looks like
- 20 patients booking a session with 10 places at the same moment produce exactly 10 bookings, each with a different serial. The other 10 are told it is full.
- A booking made while the session is being cancelled never leaves a live appointment in a cancelled session.
- Two simultaneous refunds can never exceed the amount paid.
- A suspended account is refused on its next request.
- A queue change appears on the patient's screen without refreshing.
- No patient can read another patient's data.
- An unapproved report is never visible to a patient.
- A failed email is retried. Each event queues one email; a crash at the wrong moment could, rarely, send it twice.
