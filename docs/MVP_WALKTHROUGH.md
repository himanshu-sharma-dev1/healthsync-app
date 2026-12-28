# A HealthSync visit from booking to follow-up

The fastest way to try the clinic is to follow a single appointment across three tabs. Use fictional details throughout. All times in the clinic are in India Standard Time. The domain shares records across sessions, so use the appointment number to identify the visit you created.

[Set up or sign in](CLINIC.md) · [Find the code and tests](CLINIC_STRUCTURE.md)

## Explore the examples first

Open **Sandbox → Patient portal → My records**. On desktop, the records link may be under **More**. On a phone, use the top-right menu. The default example history has four signed visits. Search for `activity journal` to narrow it to two. Choose **With prescriptions** to see one. Download the summary and prescription, then find the matching receipt in **Payments**. Use **Clear filters** to return to the full timeline.

The shared sandbox preserves changes, so counts can differ after other visitors use it. A newly registered account has a separate history. See [example records](CLINIC.md#where-the-examples-appear) for each role. To walk through an entire visit yourself, book a fresh slot below.

## Prepare the workspaces

1. Open **Sandbox** at the clinic's `/login` page. Choose **Patient portal** and sign in as Maya Shah. The domain asks for the private clinic code. A default local installation skips that field.
2. Open **Demo guide** on the dashboard. Use the two links to open the doctor and admin sign-in pages in their own tabs. Sign in as Dr. Aditi Rao and Vikram Das. Each session stays in its own tab. On a small screen, open the menu at the top right to see the workspace sections.
3. Book with the doctor who is signed in. If several people are using the same sandbox, match the doctor, date, time and appointment number. The guide's shortcut opens the next upcoming visit, which may differ from the one you just booked.

## Follow one appointment

| Who | What to do | How to check it worked |
| --- | --- | --- |
| Patient | Choose **Book appointment**, Dr. Aditi Rao and a free time. Enter “Review my fictional activity journal” and reserve. | The fee comes from the doctor's profile. The held slot has a countdown. Refresh to reopen the same reservation. |
| Patient | Choose **Approved** at checkout, pay the sandbox amount and download the receipt. | The receipt identifies the appointment, amount and transaction. The visit is confirmed. No real card is needed. |
| Patient | Edit the visit details. Open **Add document**, paste a sample journal, check the fields and confirm sharing. Save the calendar event and check in. | The patient and doctor can open the reviewed text. The admin sees the arrival and receipt. The calendar file omits the reason and journal. |
| Doctor | Filter the queue by **Checked in**. Open the matching appointment, read the patient's text and select **Start consultation**. | The doctor sees the intake. The patient sees the visit in progress. Only the doctor can edit a clinical draft. |
| Both | Select **Join video**, preview devices, then **Enter room**. Send a visit message, try mute or camera off and leave the call. | A preview alone does not count as entry. Once both have entered, each sees the other's status. Leaving permits rejoining while the consultation stays open. |
| Doctor | Enter a fictional summary and instructions, add an example medicine with a schedule and choose a future recheck date. Save a draft. | After reload, the doctor can resume it. Neither the patient nor the administrator can read the draft. |
| Doctor | Choose **Review and sign**, check the release preview and choose **Sign and release**. | The room closes. The patient gets a signed record and schedule. The follow-up appears for coordination. |
| Patient | Open **My records**. Search for “journal”, download the visit summary and save the separate prescription. | The summary includes the instructions. The prescription omits the general note. The payment receipt is separate in billing. |
| Patient | Open **Medicines**. Check **Week** for future entries. For a due entry, use **Taken** or **Skipped**, then inspect **History**. | A future dose cannot be reported early. A correction on the current revision is visible to the doctor. Opening a reminder takes you to the scheduled entry. |
| Patient and admin | The patient selects **Request booking help**. In **Follow-ups**, the admin takes ownership, selects **Invite patient** and reviews the invitation before sending. | Maya sees the invitation in her inbox. The staff queue shows **Awaiting patient**. The admin has no access to the clinical instructions. |
| Patient or admin | Choose **Schedule recheck**, reserve a slot and confirm checkout. Open the linked appointment from the first visit. | All three roles see the linkage. A recheck cancelled before it takes place returns the original task to the queue. |
| Admin | Open the report for the visit's service date and filter by the clinician. Open the day, find the visit, then check **Operations log**. | The report exports daily totals only. Appointments use service dates. Payments, refunds and activity use their own dates. |

**Alternative start at reception** — Sign in as Admin and choose **Reception**. Look up an active patient or register a fictional one. Reserve a slot, collect the sandbox payment and check the patient in. A registered patient uses **Sign in** with their own credentials, can change the initial password and enters their own private intake before the consultation starts. Continue at the doctor step above.

## Try the assistant with a source you can check

- **During a call**, the patient may allow transcription. Each person separately enables capture of their own microphone. Speak a short fictional sentence in English. Review the recognized text and the sources in **Prepare draft**. The doctor decides what to include. Withdrawing consent stops further transcription. Existing text remains on the visit.
- **On a return visit**, the same doctor can search previous signed records for “activity journal”. Choose **Find passages** and **Open source**. Compare the displayed text with the signed record. **Back to current visit** restores the editor and local text in the same tab. During a video call the source opens in a dialog so the call stays connected. A first visit may have no matches.
- **As the patient**, try **My latest instructions**. Check the answer against the signed summary. A question about messages awaiting a reply uses sender and time, without sending conversation text to the assistant.
- **As the administrator**, compare totals with the practice report for the same date. An approved sandbox payment made today for a future visit counts today in revenue and on the future date in the appointment list.

The local assistant helps find information, transcribe consented speech and extract passages. A clinician reviews and signs every release. There is no automated diagnosis, prescribing or clinical decision-making.

## Repeat with one thing going wrong

| Exercise | Expected result | Browser coverage in `client/e2e/` |
| --- | --- | --- |
| Choose **Delayed confirmation** and reopen the payment in the admin tab | **Check payment** reconciles the original attempt. A repeat check does not duplicate the charge. | `operations.spec.ts` |
| Lose camera access or leave the call | Try audio only or continue with visit messages. A participant can rejoin the open visit. | `room.spec.ts`, `clinic.spec.ts` |
| Select an unreadable PDF or remove a document | The patient can paste corrected text. Only deliberately shared text is visible to the doctor. | `preparation.spec.ts` |
| Amend a signed prescription with the patient's tab still open | A fresh export rechecks the release. Earlier summaries say **SUPERSEDED** on every page. The current prescription uses the latest revision. | `documents.spec.ts` |
| Save a newer draft in a second doctor tab | An obsolete preview cannot be signed. Compare the versions and choose the copy to load. An amendment that only corrects the summary preserves pending dose links. | `amendments.spec.ts` |
| Snooze an alert, then correct a recorded dose | The scheduled time stays fixed. The record shows the correction. After a prescription change, **View earlier prescription** opens the signed version for that report and marks it as superseded. | `medicines.spec.ts` |
| Switch between two conversations | Each visit retains its own unsent text in the current tab. Reading one conversation leaves unrelated alerts alone. | `messages.spec.ts` |
| Request help with a follow-up | Staff can own the task, send an invitation and book a linked visit without seeing the signed note. | `follow-ups.spec.ts` |

The [verification guide](CLINIC_STRUCTURE.md#repeatable-verification) also covers the isolated database restart, assistant outage and a call through a temporary TURN relay. Use the [integration limits](CLINIC.md#integration-limits) when presenting the demo. The scope is a single outpatient practice with synthetic data, sandbox payments and a private mail sink. Laboratory and pharmacy work is deferred.
