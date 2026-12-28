# HealthSync clinic

Follow one fictional appointment from booking to a signed summary, a reminder and a follow-up. The demo uses a local payment ledger, simulated media devices and a private test mailbox.

[Watch the 1 min 47 sec walkthrough](showcase/walkthrough.mp4) · [Read the visual guide](showcase/visual-guide.pdf) · [Browse the gallery](showcase/README.md) · [Download the offline ZIP](https://raw.githubusercontent.com/himanshu-sharma-dev1/healthsync-app/main/docs/showcase/HealthSync-walkthrough.zip)

## Find the example records

1. [Start the clinic or sign in](CLINIC.md#get-in). Choose **Sandbox → Patient portal** to open Maya Shah's shared workspace.
2. Open **My records** under **More** or the phone menu. A fresh example practice shows **4 signed visits**. Search for `activity journal` to see two visits. Choose **With prescriptions** to see one. **Clear filters** restores the full timeline.
3. Open the latest summary and download the separate prescription. Use **Payments** to find the receipt. The shared demo starts with four completed visits and one upcoming booking.

A personal account starts empty. Its records appear when the assigned doctor signs a visit. The [access guide](CLINIC.md#where-the-examples-appear) explains what each role can see and why counts may change.

[![Maya's four signed visits, with the latest fictional prescription and follow-up](showcase/records-desktop.png)](showcase/records-desktop.png)

[View the phone layout](showcase/records-phone.png)

## Walk through a visit

| Workspace | Try this | Preview |
| --- | --- | --- |
| Patient | Reserve a slot, check in, read the signed summary and log a practice reminder | [Dashboard](showcase/screens/desktop/dark/patient.png) · [Medicines](showcase/screens/phone/light/medicines.png) |
| Doctor | Check the queue, review a source, join a call and sign or amend the visit | [Queue](showcase/screens/desktop/light/doctor.png) · [Consultation](showcase/screens/desktop/dark/consultation.png) |
| Administration and reception | Book for a patient, check a payment and coordinate a recheck without opening private notes | [Reception](showcase/screens/desktop/dark/reception.png) · [Daily report](showcase/screens/desktop/light/reports.png) |

- [Step-by-step walkthrough](MVP_WALKTHROUGH.md) covers the handoffs between roles and ways to test a failed payment, interrupted call or conflicting edit.
- [Clinic guide](CLINIC.md) covers the Docker setup, remote login, reminder preferences, receipts and integration limits.
- [Architecture and verification](CLINIC_STRUCTURE.md) maps the services, API routes, permissions, assistant and repeatable browser checks.
- [Video captions](showcase/walkthrough.srt) and sample PDFs for a [receipt](showcase/samples/receipt.pdf), [visit summary](showcase/samples/summary.pdf) and [prescription](showcase/samples/prescription.pdf) are available separately.

## Roadmap and archive

The [product plan](PRODUCT_PLAN.md) and [engineering plan](ENGINEERING_PLAN.md) cover possible future work. Laboratory and pharmacy workflows remain outside this outpatient MVP.

The original hackathon materials remain available in the [project archive](../README.md#original-hackathon-project), [design presentation](HealthSync_Design_Presentation.pdf), [slides](slides/), [information architecture](INFORMATION_ARCHITECTURE.md), [manual cases](MANUAL_TEST_CASES.md) and [original test notes](AUTOMATED_TESTS.md). Use the [current verification guide](CLINIC_STRUCTURE.md#repeatable-verification) to check the clinic today.
