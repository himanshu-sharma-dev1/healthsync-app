# HealthSync clinic

Start with a patient's question and end with a signed record, a reviewed result and a trackable follow-up. This personal project uses fictional information and test payments.

[Watch without signing in](https://iktaratech.com:9019/watch/) · [Five videos and captions](clinic/watch/README.md) · [Visual walkthrough](clinic/README.md) · [Download the illustrated guide](clinic/guide.pdf) · [Set up the clinic](CLINIC.md) · [Follow an appointment](MVP_WALKTHROUGH.md)

## Find the example records

1. On the login page, choose **Explore clinic → Patient → Maya Shah**. The hosted clinic asks for a private access code. Select **Open workspace**.
2. Open **My health → My records** in the sidebar or choose **My health** on the bottom bar. Maya starts with four signed visits. Type `journal` to highlight matching text or choose **With prescriptions** to see the signed example. Clear the filters to see all visits.
3. Download the prescription, choose **View medicine schedule**, then return to the visit for test and pickup status. Find the matching receipt under **Payments**.

**Sign in** opens an individual workspace on the configured domain. A new patient sees an empty timeline until a doctor signs a visit for that person. The example data stays separate. Counts can change as visitors use the shared clinic.

[![Patient dashboard with the next visit and medicine reminders](clinic/patient.png)](clinic/patient.png)

## Choose a workspace

| Person | What to check | Screen |
| --- | --- | --- |
| Patient | Start with symptoms, choose a doctor, check out, meet the doctor and follow the care plan | [Intake](clinic/intake.png) · [Records](clinic/records.png) · [Medicine log](clinic/medicines-phone.png) |
| Doctor | See arrival, review an earlier visit, prepare a draft, sign or amend it and release reports | [Practice dashboard](clinic/doctor.png) · [Patient list](clinic/patients.png) · [Briefing](clinic/briefing.png) |
| Admin | Collect a test payment, coordinate a return visit and investigate a failed delivery | [Overview](clinic/admin.png) |
| Laboratory | Find orders, track collection and submit a versioned report | [Lab worklist](clinic/lab.png) |
| Pharmacy | Record a partial handoff, place a hold and inspect the balance | [Prescription queue](clinic/pharmacy.png) |

## Engineering notes

- [How the clinic works](CLINIC_STRUCTURE.md) maps active files, service boundaries, role permissions and the test commands.
- [Assistance and evidence](AI_WORKFLOWS.md) explains what runs locally, what Gemini sees and which decisions require a person.
- [Payment verification](PAYMENTS.md) covers built-in Stripe and Razorpay simulations, reception and optional external test adapters.
- [FHIR export and sharing](INTEROPERABILITY.md) maps the three ABDM document profiles, local consent and the independent RxNorm and DailyMed reference panel.
- [Verification and open work](VERIFICATION.md) records the checks performed and the limits of the demonstration.

## Earlier versions

The archived tour shows the three-workspace interface. The navigation and role selection have changed since that recording.

[Watch the 1 min 47 sec walkthrough](showcase/walkthrough.mp4) · [Read the visual guide](showcase/visual-guide.pdf) · [Browse the gallery](showcase/README.md) · [Download the offline ZIP](https://raw.githubusercontent.com/himanshu-sharma-dev1/healthsync-app/main/docs/showcase/HealthSync-walkthrough.zip)

[Video captions](showcase/walkthrough.srt) and sample PDFs for a [receipt](showcase/samples/receipt.pdf), [visit summary](showcase/samples/summary.pdf) and [prescription](showcase/samples/prescription.pdf) are available separately.

The [product proposal](PRODUCT_PLAN.md) and [engineering proposal](ENGINEERING_PLAN.md) give the original direction.

The original hackathon materials remain available in the [project archive](../README.md#original-hackathon-project), [design presentation](HealthSync_Design_Presentation.pdf), [slides](slides/), [information architecture](INFORMATION_ARCHITECTURE.md), [manual cases](MANUAL_TEST_CASES.md) and [original test notes](AUTOMATED_TESTS.md). Use the [current verification guide](CLINIC_STRUCTURE.md#repeatable-verification) to check the clinic today.
