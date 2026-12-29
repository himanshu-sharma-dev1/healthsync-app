# HealthSync | Closing the loop after an outpatient visit

> Historical proposal. See the [current walkthrough](MVP_WALKTHROUGH.md) and [implementation map](CLINIC_STRUCTURE.md) for the running project. Test orders, clinician release and prescription pickup now work with fictional data. Inventory, external exchange and hospital deployment remain open.

**Proposal • Baseline 9bf8001 • [Engineering plan](ENGINEERING_PLAN.md)**

A patient leaves a consultation with a lab order, a prescription and a follow-up due next week. Who will notice if the result never arrives, the clinician has not reviewed it or the patient cannot attend? Start with a shared worklist that answers those questions.

The first release is a synthetic outpatient demonstration. Real clinical use requires separate clinical, privacy, security, operational and regulatory review. Existing hackathon screens illustrate intent and do not establish readiness.

## One visit from start to finish

1. Reception verifies the synthetic patient record, selects an available clinician and books one slot. A competing request sees that the slot is taken.
2. Billing displays the server-calculated fee. A pending payment remains pending until the backend receives verified confirmation. The patient can retry without creating another appointment.
3. On arrival the patient checks in. A clinician opens the encounter, reviews the intake, records findings and signs the visit note. Drafts remain distinct from signed records.
4. The clinician requests a laboratory investigation and names a reviewer. The laboratory accepts the order, records specimen collection and releases a verified report.
5. A review task appears for the responsible clinician. Delivery to the inbox alone cannot complete it. An amended report creates a new review obligation.
6. A signed prescription reaches the pharmacy. A partial dispense leaves a visible balance. Medication reminders follow the authorized schedule and patient preferences.
7. The care coordinator schedules a recheck. A missed appointment creates an outreach task. The patient sees the next step, contact channel and appointment history.
8. The episode can close when every outstanding obligation has a recorded disposition. A supervisor can reopen a case and see the earlier history.

## Workspaces and feature inventory

| Workspace | First usable capability | Later expansion |
| --- | --- | --- |
| Patient | Appointment status, visit summary, released results, prescriptions, reminders and receipts | Delegated access, multilingual instructions, accessible downloads and preferences |
| Reception | Patient lookup, registration, provider calendars, check-in, reschedule and cancellation | Waitlists, room allocation, department transfers and assisted booking |
| Clinician | Daily queue, patient timeline, intake, notes, orders, prescriptions and review inbox | Templates, referral tracking, covering clinician and multidisciplinary review |
| Laboratory | Order queue, specimen status, rejection reason, verification and amended reports | External lab adapters, barcode scanning and turnaround analysis |
| Pharmacy | Signed orders, partial fulfillment, dispense history and unavailable items | Batch and expiry tracking, inventory thresholds and authorized substitutions |
| Care coordination | Due dates, outreach attempts, unanswered messages and missed follow-ups | Team handover and escalation policies configured by clinical leadership |
| Billing | Fee schedule, verified payments, receipts, cancellation and refunds | Reconciliation, insurer workflows and financial exports |
| Administration | Staff roles, facilities, permissions, access history and operational reports | Multi-site configuration, integrations and audit exports |

### Worklist behavior

Each entry shows the patient reference, task, accountable person or queue, due time, last action, reason for delay and next permitted actions. Sort overdue items before upcoming work. Provide filters for unassigned, blocked, awaiting patient and awaiting clinician. Display the facility time zone. Distinguish acknowledged, attempted, completed and declined.

A reassignment remains visible to the original owner until accepted by the covering team. An unavailable provider routes to a designated supervisor. Clinical escalation timing must come from an approved local policy. Do not let a model invent urgency.

## Communication and remote care

- Let patients choose permitted channels, language and quiet hours. Keep sensitive information out of external notification previews.
- Track queued, delivered, failed and acknowledged separately. A delivery receipt does not prove understanding or medication adherence.
- A waiting room shows actual session presence. If video fails, offer reconnection or rescheduling. A local camera preview must never appear to be a connected appointment.
- Show reminder changes immediately after a clinician amends or stops a prescription. Cancel future messages tied to superseded orders.
- Provide a non-digital pathway for patients who need assistance. Record who performed an action on their behalf.

## AI features and limits

| Assistance | Inputs and output | Required control |
| --- | --- | --- |
| Visit preparation | Permitted previous encounters into a dated summary with source links | Flag conflicting entries and omissions |
| Note drafting | Consented synthetic transcript into an editable draft | Clinician reviews and signs. Keep draft provenance |
| Document intake | Extract identifiers, dates and fields from sample reports | Show source region and require confirmation before filing |
| Follow-up assistant | Explain why a task remains open and draft an outreach message | Staff confirms recipient and message |
| Operations analytics | Summarize aggregate wait times, no-shows and lab turnaround | Restrict scope and suppress identifying detail |
| Patient navigation | Explain booking steps and approved visit instructions | Refer clinical questions to the care team |

Keep diagnosis, prescribing, dose changes, report verification and clinical decisions with authorized professionals. The core workflow must remain usable with AI disabled.

## Pilot and expansion decision

Demonstrate a successful visit, a conflicted booking, an unavailable payment provider, a rejected specimen, a revised report and a missed follow-up. Ask a receptionist and a clinician to walk through synthetic examples. Record where ownership becomes unclear. Measure unassigned tasks, time to review, duplicate bookings, unresolved delivery failures and missed follow-ups with explicit denominators.

Expand into inpatient beds, insurance claims or full inventory procurement only after the outpatient workflow has a validated owner and repeatable acceptance tests. A successful portfolio demo is not authorization to handle real records.
