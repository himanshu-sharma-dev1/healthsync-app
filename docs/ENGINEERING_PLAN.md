# HealthSync | Outpatient workflow engineering plan

> Historical proposal. See the [current walkthrough](MVP_WALKTHROUGH.md) and [implementation map](CLINIC_STRUCTURE.md) for the running project. Test orders, clinician release and prescription pickup now work with fictional data. Inventory, external exchange and hospital deployment remain open.

[Product plan](PRODUCT_PLAN.md) · Target design against 9bf8001

## Repair the transaction path first

| Current implementation | Risk | First change |
| --- | --- | --- |
| [Booking page](../client/src/pages/BookAppointment.jsx) saves locally before confirmation and navigates on failure | A rejected booking appears valid | Wait for a server ID, preserve the form on error and show alternatives for conflicts |
| [Appointment model](../server/src/models/Appointment.js) requires specialty and amount, missing from the booking payload | Validation can fail even for an available slot | Resolve clinician specialty and fee on the server and persist a priced snapshot |
| [Dashboard](../client/src/pages/Dashboard.jsx) and [appointments](../client/src/pages/Appointments.jsx) use separate local or sample records | The same patient sees inconsistent visits | Read one scoped appointment service. Show empty, offline and retry states |
| [Payment routes](../server/src/routes/payments.js) can turn provider failure into paid status | An unpaid visit can look settled | Isolate sandbox adapters, remove success fallbacks and reconcile uncertain outcomes |
| [Success page](../client/src/pages/PaymentSuccess.jsx) simulates verification | A redirect can trigger a misleading confirmation | Query server status and send confirmations only after a verified transition |
| [Waiting room](../client/src/pages/WaitingRoom.jsx) simulates presence | A patient can believe a clinician has joined | Use authenticated room events and explicit connection states |
| [Prescription editor](../client/src/pages/DoctorPrescription.jsx) saves to browser storage | Records are device-specific | Persist versioned drafts and signed orders with role checks |
| [Metrics](../client/src/components/PerformanceMetrics.jsx) includes generated readings | Demonstration values resemble actual telemetry | Remove generated readings from ordinary sessions and instrument real timings |

Keep demo data in an explicitly labeled sandbox with a separate database, synthetic identities, local message sink and provider test adapters. An outage must never switch an ordinary session into demo mode.

## Domain ownership

Retain React, Express and MongoDB for the first implementation. Move behavior out of page components and route handlers one workflow at a time. A domain exports commands and queries. Handlers validate input and permissions. Only the owning service mutates its records.

| Domain | Records and invariants |
| --- | --- |
| Identity | Facility membership, patient relationships, practitioner roles, delegated access and consent |
| Scheduling | Slot reservation, appointment, time zone and reschedule history. One active reservation per constrained slot |
| Encounters | Visit, draft note, signed revision and amendment. Preserve previous signed versions |
| Orders and results | Order, specimen, report revision and review acknowledgement. Link a review to the exact revision |
| Medication | Signed prescription, dispense and remaining quantity. Block fulfillment of stopped or superseded orders |
| Coordination | Task, owner, due date, escalation, disposition and reassignment history |
| Billing | Priced appointment, payment attempt, provider event, receipt and refund. Preserve every transition |
| Communication | Consent, delivery attempt, template revision, patient preference and outbox |
| Audit | Actor, purpose, resource reference, time, action and outcome. Avoid clinical text in logs |

### State transitions

- **Booking** moves from reserved to confirmed, checked in and completed. Cancellation or expiry releases the slot. Rescheduling secures the new slot before releasing the old one.
- **Payment** moves from created to pending, then verified, failed or awaiting reconciliation. A verified payment can enter refund processing. A timeout alone establishes neither success nor failure.
- **Lab order** moves from ordered to accepted, collected, processing and verified. Rejection records why, informs the owner and opens a replacement task where required. A correction creates a new report revision.
- **Review** moves from assigned to acknowledged to action recorded. A message sent to a patient does not by itself close the review.
- **Follow-up** moves from due to scheduled to attended, or to missed and outreach pending. Close only with an explicit disposition and actor.

Keep clinical status separate from financial status. Clinical staff determine care priorities independently of payment processing.

## API and consistency design

| Proposed operation | Required behavior |
| --- | --- |
| POST /api/appointments | Authorize patient or delegate, validate slot, calculate fee, return canonical ID. Return conflict for an occupied slot |
| GET /api/appointments | Restrict by patient relationship, clinician assignment and facility. Paginate with stable ordering |
| POST /api/billing/events | Verify provider authenticity, event identity, amount, currency and appointment binding. Deduplicate retries |
| POST /api/encounters/{id}/orders | Require clinician authority and an assigned reviewer. Persist order and handoff together |
| POST /api/reports/{id}/verify | Require authorized lab staff, expected version and audit reason. Enqueue one review task |
| POST /api/reviews/{id}/complete | Require responsible clinician, current report revision and documented action |
| GET /api/worklist | Apply server-side permissions before filtering or counting. Return owner and due time |

Use an atomic reservation or unique active-slot constraint. The current check followed by create in [appointment routes](../server/src/routes/appointments.js) needs a concurrency test. Store UTC instants and the original facility time zone. Use integer minor currency units and explicit currency. Scope idempotency keys to actor and operation. Reject reuse with different payloads.

Persist the business change and outbox entry atomically on a transaction-capable deployment. Workers retry transient failures with backoff and put exhausted deliveries into a staff-visible queue. Before sending, recheck consent, recipient and the current order revision. Reconcile provider events after downtime.

## Interoperability and AI

Map internal records at an adapter boundary. Start with synthetic [FHIR R4 ServiceRequest](https://hl7.org/fhir/R4/servicerequest.html) for lab orders, [DiagnosticReport](https://hl7.org/fhir/R4/diagnosticreport.html) for reports and [MedicationRequest](https://hl7.org/fhir/R4/medicationrequest.html) for prescriptions. Resolve identifiers, units, codes, versions and local implementation profiles before exchanging records. Mapping names alone does not establish conformance.

Give the drafting service only approved, scoped inputs. Preserve source references, model and prompt revisions, reviewer edits and signature state. Check for fabricated findings, omitted facts, wrong-patient references and unsupported medication changes using synthetic fixtures. Disable external AI calls by default in tests. A model cannot sign, prescribe, release results or settle payments.

## Reviewable delivery increments

1. **Booking contract.** Add Supertest coverage for required fields, time zones, duplicate requests and concurrent slot selection. Add client tests that rejected requests never navigate to checkout.
2. **Payment truth.** Test provider timeout, forged or duplicate callbacks, amount mismatch, delayed success and refund. Assert one receipt and one notification per verified event.
3. **Unified views.** Replace local patient and clinician records with authorized reads. Verify a second browser sees the same appointment and another account cannot see it.
4. **Lab and review workflow.** Test specimen rejection, clinician absence, stale completion and amended results. Assert every open obligation has an owner.
5. **Medication and follow-up.** Test partial dispense, discontinued orders, missed visits, opt-out, quiet hours and delivery retries.
6. **Operational readiness.** Exercise restore, audit export, notification outage and AI-disabled operation. Record recovery time and unfinished work. Verify sandbox isolation and log redaction.

Use synthetic fixtures throughout. Before any real deployment, document applicable privacy obligations, approved vendors, retention, incident response, clinical governance, accessibility, restore testing and sign-off by the responsible organization.
