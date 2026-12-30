# A HealthSync visit from booking to follow-up

The fastest way to try the clinic is to follow a single appointment across separate tabs for the patient, doctor and reception, then add the lab and pharmacy. Use fictional details throughout. All times in the clinic are in India Standard Time. Use **Explore clinic** in each tab and match the visit number. The individual account area has a separate database.

[Set up or sign in](CLINIC.md) · [Find the code and tests](CLINIC_STRUCTURE.md) · [Full walkthrough and focused demos](clinic/watch/README.md) · [Illustrated guide](clinic/guide.pdf)

## Explore the examples first

Choose **Explore clinic → Patient → Maya Shah** and open **My health → My records**. The default example history has four signed visits. Search for `activity journal` to narrow it to two. Choose **With prescriptions** to see one. Download the summary and prescription, then find the matching receipt in **Payments**. Use **Clear filters** to return to the full timeline.

The shared clinic preserves changes, so counts can differ after other visitors use it. A newly registered account has a separate history. See [example records](CLINIC.md#where-the-examples-appear) for each role. To walk through an entire visit yourself, book a fresh slot below.

## Prepare the workspaces

1. Open **Explore clinic** at the clinic's `/login` page. Choose **Patient portal** and sign in as Maya Shah. The domain asks for the private clinic code. A default local installation skips that field.
2. Open **Demo guide** on the dashboard. Use the role shortcuts to open the doctor and admin sign-in pages in their own tabs. Sign in as Dr. Aditi Rao and Vikram Das. Each session stays in its own tab. On a small screen, open the menu at the top right to see the workspace sections.
3. Book with the doctor who is signed in. If several people are using the same example clinic, match the doctor, date, time and appointment number. The guide's shortcut opens the next upcoming visit, which may differ from the one you just booked.

## Follow one appointment

| Who | What to do | How to check it worked |
| --- | --- | --- |
| Patient | Choose **Start a visit**. Type “My routine changed yesterday. What should I bring?” Choose **Review my note**, check the highlighted excerpts, then **Choose a doctor**. | Check that the reason is intact. Edit it, return to **Start a visit**, then reopen the directory. The latest text follows you in the same session. |
| Patient | Try **Ask about times** for tomorrow afternoon, or filter the directory by date, doctor and time of day. Select an opening with Dr. Aditi Rao. Review the fee and choose **Reserve appointment**. | Selecting a suggestion leaves the decision to you. The reserved slot has a countdown. Refresh to reopen the same reservation. |
| Patient | Keep **Quick pay** selected and press **Pay**. Choose **View receipt → Download receipt** on the confirmed visit. | The receipt identifies the appointment, amount and transaction. Check-in is next. [Card and UPI](PAYMENTS.md) are optional local simulations. |
| Patient | Edit the visit details. Open **Add document**, paste a sample journal, check the fields and confirm sharing. Save the calendar event and check in. | The patient and doctor can open the reviewed text. The admin sees the arrival and receipt. The calendar file omits the reason and journal. |
| Reception and doctor | Find Maya by name or appointment time in **Front desk** and in the doctor's **Patient queue**. The doctor opens the appointment, reads the intake and selects **Start consultation**. | Reception sees the arrival without the private intake. The patient sees the visit in progress. Only the doctor can edit a clinical draft. |
| Both | Select **Join video**, preview devices, then **Enter room**. Send a visit message, try mute or camera off and leave the call. | A preview alone does not count as entry. Once both have entered, each sees the other's status. Leaving permits rejoining while the consultation stays open. |
| Doctor | Enter a fictional summary and instructions, add an example medicine with a schedule and choose a future recheck date. Save a draft. | After reload, the doctor can resume it. Neither the patient nor the administrator can read the draft. |
| Doctor | Choose **Review and sign**, check the preview and the limited prescription checks, then choose **Sign and release**. | The room closes. The patient gets a signed record and schedule. The follow-up appears for coordination. |
| Patient | Open **My records**. Search for “journal”, download the visit summary and save the separate prescription. | The summary includes the instructions. The prescription omits the general note. The payment receipt is separate in billing. |
| Patient | Open **Your care plan → Ask about this visit → What were my instructions?** Select **Show in record**. Then ask a question outside the signed text and review the proposed message. | The link highlights the instruction on this visit. A message reaches the doctor only after you choose to send it. |
| Patient | Open **View medicine schedule** on the prescription. Use **Show full schedule** and check **Week** for future entries. For a due entry, use **Taken** or **Skipped**, then inspect **History**. | A future dose cannot be reported early. A correction on the current revision is visible to the doctor. Opening a reminder takes you to the scheduled entry. |
| Patient and admin | The patient selects **Request booking help**. In **Follow-ups**, the admin takes ownership, selects **Invite patient** and reviews the invitation before sending. | Maya sees the invitation in her inbox. The staff queue shows **Awaiting patient**. The admin has no access to the clinical instructions. |
| Patient or admin | Choose **Schedule recheck**, reserve a slot and confirm checkout. Open the linked appointment from the first visit. | All three roles see the linkage. A recheck cancelled before it takes place returns the original task to the queue. |
| Admin | Open the report for the visit's service date and filter by the clinician. Open the day, find the visit, then check **Operations log**. | The report exports daily totals only. Appointments use service dates. Payments, refunds and activity use their own dates. |

**Alternative start at reception** — Sign in as Admin and choose **Reception**. Look up an active patient or register a fictional one. Reserve a slot, collect the sandbox payment and check the patient in. A registered patient uses **Sign in** with their own credentials, can change the initial password and enters their own private intake before the consultation starts. Continue at the doctor step above.

## Finish a test and a prescription handoff

1. Open the in-progress or completed appointment as the assigned doctor. Under **Test requested**, enter a fictional name, then choose **Place order**.
2. In **Laboratory**, search for the request. Choose **Accept order → Record collection → Begin processing**. Enter a fictional report and choose **Verify report**. The patient sees its status. The report text remains hidden.
3. In **Orders & results**, the doctor opens the matching line, enters a review and chooses **Release to patient**. Open **Tests & pickup** as that patient. The text and doctor's review should appear together.
4. Try **Amend report** as the lab. Include a reason. The patient keeps the previously released report. The amendment needs a fresh review and release. A rejected order follows a separate route back to the doctor for reordering.
5. In **Pharmacy**, open a signed item with several remaining practice units. Enter a partial count and choose **Record handoff**. Refresh and verify the remaining balance from both sides. Place a hold with a reason, resume it, then choose **Use remaining** to complete it.
6. Compare the admin **Care handoffs** page to the other views. It shows progress without the result text or medicine details.

The count is a demonstration convention of one practice unit per scheduled time. There is no drug inventory, dose calculation or actual dispensing.

## Export one signed version

Open **My records → Export or share** as Maya. Choose a prescription, then **Download FHIR JSON**. Select another listed doctor and a one-hour window, review the consent statement and share. In that doctor's separate tab, open **Patients → Clinical records → Shared with me**. Check the access count as Maya, revoke and verify that a refresh removes the document from the doctor's list. [See the three example bundles and what consent covers.](INTEROPERABILITY.md)

In the pharmacy worklist or the doctor editor, choose **Medicine reference**. Select one exact example and check the sources. Confirm that no text was added to the prescription. This independent lookup uses public US product identifiers.

## Try the assistant with a source you can check

- **As any role**, open the assistant and choose **Run briefing**. Inspect the source links for each group. Try **Handoffs** or **Outstanding work**. An individual account sees its own queues. The optional Gemini control is available to adult example staff when configured and reads only counts from seeded cases. [How this works](AI_WORKFLOWS.md).
- **In My records**, choose **Find related notes**. Try `keeping a diary`. Compare a result to the original. This is a different task from finding literal occurrences of `journal` in the timeline.
- **During a call**, the patient may allow transcription. Each person separately enables capture of their own microphone. Speak a short fictional sentence in English. Review the recognized text and the sources in **Prepare draft**. The doctor decides what to include. Withdrawing consent stops further transcription. Existing text remains on the visit.
- **On a return visit**, the same doctor can search previous signed records for “activity journal”. Choose **Find passages** and **Open source**. Compare the displayed text with the signed record. **Back to current visit** restores the editor and local text in the same tab. During a video call the source opens in a dialog so the call stays connected. A first visit may have no matches.
- **As the patient**, try **My latest instructions**. Check the answer against the signed summary. A question about messages awaiting a reply uses sender and time, without sending conversation text to the assistant.
- **As the administrator**, compare totals with the practice report for the same date. An approved sandbox payment made today for a future visit counts today in revenue and on the future date in the appointment list.

The local assistant helps find information, transcribe consented speech and extract passages. A clinician reviews and signs every release. There is no automated diagnosis, prescribing or clinical decision-making.

## Test the reception path separately

On the domain, use **Sign in** with an individual patient account and a separate individual admin account. Book a free time and select **Pay at reception**. The visit should be confirmed with payment still due. Enter a fictional reference as the administrator, confirm the amount and record collection. Reload the patient view to find the receipt. Request a cancellation and have the administrator record a separate test refund reference. Only then should the receipt show a refund. See [payments](PAYMENTS.md) for the gateway checks.

## Repeat with one thing going wrong

| Exercise | Expected result | Browser coverage in `client/e2e/` |
| --- | --- | --- |
| Choose **Test options → Delayed confirmation** and reopen the payment in the admin tab | **Check payment** reconciles the original attempt. A repeat check does not duplicate the charge. | `operations.spec.ts` |
| Lose camera access or leave the call | Try audio only or continue with visit messages. A participant can rejoin the open visit. | `room.spec.ts`, `clinic.spec.ts` |
| Select an unreadable PDF or remove a document | The patient can paste corrected text. Only deliberately shared text is visible to the doctor. | `preparation.spec.ts` |
| Amend a signed prescription with the patient's tab still open | A fresh export rechecks the release. Earlier summaries say **SUPERSEDED** on every page. The current prescription uses the latest revision. | `documents.spec.ts` |
| Save a newer draft in a second doctor tab | An obsolete preview cannot be signed. Compare the versions and choose the copy to load. An amendment that only corrects the summary preserves pending dose links. | `amendments.spec.ts` |
| Snooze an alert, then correct a recorded dose | The scheduled time stays fixed. The record shows the correction. After a prescription change, **View earlier prescription** opens the signed version for that report and marks it as superseded. | `medicines.spec.ts` |
| Switch between two conversations | Each visit retains its own unsent text in the current tab. Reading one conversation leaves unrelated alerts alone. | `messages.spec.ts` |
| Request help with a follow-up | Staff can own the task, send an invitation and book a linked visit without seeing the signed note. | `follow-ups.spec.ts` |

The [verification guide](CLINIC_STRUCTURE.md#repeatable-verification) also covers the isolated database restart, assistant outage and a call through a temporary TURN relay. Use the [integration limits](CLINIC.md#integration-limits) when presenting the demo. The scope is a single outpatient practice with synthetic data, sandbox payments and a private mail sink. Laboratory and pharmacy work is deferred.
