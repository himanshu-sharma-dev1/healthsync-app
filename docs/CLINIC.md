# HealthSync outpatient clinic

One appointment links the patient, assigned doctor, reception, laboratory and pharmacy. The active project covers outpatient coordination, from the first question through signed instructions and follow-up.

Use **fictional information only**. This personal project uses India Standard Time. There are no live charges, external lab connections or real prescriptions. The [implementation map](CLINIC_STRUCTURE.md) explains the two workspaces available at sign-in.

## Get in

### On the configured server

Choose **Watch demo** on the [home page](https://iktaratech.com:9019/) or open the [video library](https://iktaratech.com:9019/watch/). The five videos use fictional data and need no access code. Inside **Explore clinic**, choose **Demo guide → Watch this role in the full walkthrough** to open a chapter in a new tab. [Offline files and captions](clinic/watch/README.md) are available in this repository.

Open **[HealthSync](https://iktaratech.com:9019/login)**. Choose the entry that fits your goal.

- **Sign in** uses an email and password. New patient accounts start with no signed records. A one-time account file provisions 16 individual accounts for a fresh domain deployment. There is one patient, one administrator, one lab user, one pharmacy user and twelve doctors. Patients can also register with the clinic access code.
- **Explore clinic** opens shared fictional records. Select a role, choose an example name when prompted, enter the private clinic code and choose **Open workspace**. A separate password is unnecessary. Use **Demo guide** to open other role logins in separate tabs. Duplicating a signed-in tab may copy its session.

| Workspace | Example | Start here |
| --- | --- | --- |
| [Patient](https://iktaratech.com:9019/login?portal=patient) | Maya Shah | My health → My records |
| [Doctor](https://iktaratech.com:9019/login?portal=doctor) | Aditi Rao | Today or Patients → Clinical records |
| [Admin](https://iktaratech.com:9019/login?portal=admin) | Vikram Das | Front desk → Reception |
| [Laboratory](https://iktaratech.com:9019/login?portal=lab) | Kavya Singh | Lab worklist |
| [Pharmacy](https://iktaratech.com:9019/login?portal=pharmacy) | Neel Roy | Prescription queue |

Select the doctor you booked with. Each has an independent schedule and patient list. Both participants must use the same sign-in mode. On the server, the operator keeps the shared code at `.clinic/code` and initial passwords at `.clinic/private/accounts.json`. Keep both out of Git, logs and screenshots. The shared code allows access to every example role. A later password change does not update the initial password file. Restarting the service preserves existing credentials.

The server uses a temporary self-signed certificate unless the operator supplies a trusted one. Browsers can display a trust warning or block camera and microphone access. Have the operator install a trusted certificate for regular remote use. The [local setup](#on-a-new-local-machine) is also available for testing.

### Find the right workspace

| Patient | Doctor | Admin |
| --- | --- | --- |
| Home | Today | Overview |
| Find care | Patients | Front desk |
| My visits | Consultations | People |
| My health | Reviews | Billing |
| Payments | Schedule | Operations |

Use a group heading to open its first page or choose a specific page below it. The phone bar uses the shorter **Visits** label for doctor consultations. An open video room keeps its own controls. Lab and pharmacy users start on their worklists.

### Where the examples appear

A fresh example clinic contains 18 patients, 12 doctors, 51 visits, 21 signed records, 18 test orders and 18 prescription lines. The appointments include arrivals, a draft, a cancellation, missed visits and delayed test payments. Dates are relative to the first start and remain fixed on restart. Shared example users can change these records.

- **Patient** — Maya starts with four completed visits and one further booking. Search for `journal` in **My records**, choose **With prescriptions** and download Example A. Use **View medicine schedule** to see the reminders for the current signed prescription. Find reviewed results and handoffs under **Tests & pickup**.
- **Doctor** — Dr. Rao sees her own patients and assigned visits. Choose **Orders & results** for items awaiting review.
- **Admin** — Open **Payments** or **Care handoffs** to review status without opening notes, result text or medication details.
- **Lab and pharmacy** — Use the worklist filters to find an item at a particular stage. A lab user sees test orders. A pharmacy user sees signed items and handoff history.

If the timeline looks empty, clear filters and check which account is open. A separately registered patient sees only their own signed visits. **Open demo patient login** opens the shared patient login in a fresh tab. See the [gallery](clinic/README.md).

### On a new local machine

From the repository root, use Docker with the Compose plugin. The first build needs internet access for the images, JavaScript and Python packages and the English speech model. No cloud API keys are needed.

~~~sh
docker compose up -d --build --wait
docker compose ps
curl --fail http://127.0.0.1:9019/api/health
~~~

Open [local login](http://127.0.0.1:9019/login). This configuration binds the app to IPv4 loopback, with no shared code. It should stay on the development machine. The default port is 9019. `HEALTHSYNC_PORT` changes the local binding. Use `docker compose stop` and `docker compose start` to stop and resume the stack. MongoDB stores records in the `appointments` named volume. Removing that volume deletes clinic data.

For a fresh local practice with the shared logins but no examples, run `HEALTHSYNC_SAMPLE_VISITS=false docker compose up -d --build --wait`. Keep that setting for later updates if you want the practice to remain empty. Changing the setting never removes saved visits. The loader can extend the original example-only practice once. It skips a clinic with any ordinary booking or an existing expanded sample set.

### Update the domain deployment

On the configured host use the domain script for both initial setup and updates. Running the base Compose file alone changes the clinic back to the local configuration.

~~~sh
./scripts/domain.sh
docker compose -f compose.yaml -f compose.domain.yaml ps
curl --fail --cacert .clinic/tls/chain.pem https://iktaratech.com:9019/api/health
curl --fail --cacert .clinic/tls/chain.pem https://iktaratech.com:9019/demo/api/health
~~~

The script creates a private `.clinic` directory and generates a random code and bootstrap passwords on first use. The account email format is the lower-case account key followed by `@practice.example.test`. It reuses existing files. Place the certificate chain and matching private key for `iktaratech.com` at `.clinic/tls/chain.pem` and `.clinic/tls/key.pem`. With neither file present the script generates a temporary 30-day certificate. There is no automatic renewal. After replacing certificate files, validate and reload the gateway.

~~~sh
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -t
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -s reload
~~~

The gateway publishes TLS on port 9019 and forwards HTTP and WebSocket traffic to the app. MongoDB, Mailpit and the assistant have no published host ports. The main health check should report `sandbox: false` and the example check `sandbox: true`. Example entry and new registration on the domain require the clinic code. Ordinary registered accounts use **Sign in**. Password reset emails for eligible registered accounts go to private Mailpit only.

## Try one complete visit

Use **Explore clinic** for this quick walkthrough. With individual sign-in, check-in and video access require a time within one hour of the appointment.

1. **Patient** • Choose **Start a visit**, describe a fictional concern, review the note and select **Choose a doctor**. Choose Dr. Aditi Rao and an available half-hour slot. Check the prefilled reason. Reserve the appointment. The server looks up the fee and holds the slot for 15 minutes.
2. **Checkout** • Keep **Quick pay** selected and press **Pay**. **Card** runs a Stripe simulation and **UPI** runs a Razorpay simulation. All three stay inside HealthSync. Open **View receipt**, download the PDF and check in. Refresh to confirm the appointment is saved. The example clinic allows early check-in.
3. **Doctor** • Open Maya's appointment from the patient queue and choose **Start consultation**. Review the intake and any patient background shared through the visit. Saving a draft keeps it private to the assigned doctor.
4. **Both participants** • Choose **Join video**, run the camera and microphone check, then **Enter room**. Check for connected media at both ends. Try a visit message and mute. If needed use **Audio only**. Leaving the room keeps the consultation open.
5. **Optional transcript** • The patient chooses **Allow transcription**. While connected and in consultation, each participant can enable transcription for their own microphone. Use fictional English speech. The server processes audio chunks in memory and stores recognized text for the doctor. Withdrawing consent stops new transcript entries. Existing text remains in the visit.
6. **Doctor** • Try **Prepare draft**, review the excerpt and choose whether to add it. Enter a summary, instructions, an example medicine with times and duration, and a recheck date. Choose **Save draft**, **Review and sign**, then **Sign and release**. The patient can now see the signed revision. The sign-off records the doctor's identity and time within this app.
7. **Patient** • Open **My records** and download the visit PDF. In **Medicines**, use **Week** to inspect the schedule. A due dose allows **Taken**, **Skipped** or a ten-minute snooze. Check **History** after reporting a dose. Reminder preferences are in **My profile**. Open the visit and choose **Schedule recheck** to book a linked follow-up.
8. **Admin** • Review the same appointment, receipt, notification delivery and operations log. The admin view excludes the reason for the visit, notes, medication details, transcript and message bodies. Under **People**, add a fictional doctor and approve the account before testing its sign-in and practice hours.

9. **Laboratory** • After the doctor orders a fictional test, accept it, record collection and begin processing. Enter a report and verify it. The ordering doctor must review and release it before the patient can read it.
10. **Pharmacy** • Open the signed prescription line, inspect the balance and record part of it. Check the patient view after the handoff. See [the full workflow](MVP_WALKTHROUGH.md#finish-a-test-and-a-prescription-handoff).

The desktop sidebar groups related pages. On phones use the bottom bar for the main areas and the top-right menu for the full list. The assistant has a dedicated shortcut. Light and dark themes persist across reloads. English and Hindi are available on the landing page, login and navigation. Parts of the signed-in workflow remain in English.

## Features to try during a visit

- **At reception**, look up an active patient or register a fictional one. Choose the doctor and time, collect the sandbox payment and check the patient in. The patient can sign in with their own account, change the initial password and add private visit details. The payment countdown applies to unpaid holds. A payment under review stays on its original attempt.
- **Before the consultation**, the patient can edit the reason, download a private calendar event and choose **Add document**. Paste a fictional previous note or select a text, Markdown or selectable-text PDF file. The browser reads up to 3 MB and six PDF pages. Review up to 8,000 characters, correct the title, date and reference, then confirm. Only the reviewed text and fields are sent. The original file stays on the device. Patients can remove the document before the doctor starts the visit. Scans need manual transcription.
- **In the queue**, the doctor can distinguish arrival from video-room presence. Choose **In room** to find patients who have actually joined. A camera preview has no remote participant. During a call each participant can mute, stop their camera, share a screen when supported, leave and rejoin. A dropped call leaves the underlying visit open.
- **In Messages**, search names, dates and text. **Unread** counts conversations with unseen alerts in the inbox. **Needs reply** shows conversations where the other participant wrote last and replies are still allowed. Drafts stay in memory for that tab and visit. Use Shift+Enter for a new line on a physical keyboard. Closed conversations with messages remain readable.
- **After signing**, the patient can save the full summary or just the current prescription. A receipt contains the transaction and net amount. Superseded summaries remain available and carry a warning on each page. The export reloads the visit first. For scripts outside the built-in PDF font, the browser draws the affected text using local fonts. Those lines may be unavailable for text selection.
- **When amending a visit**, the doctor sees which fields changed and can expand the prior signed version before release. Keeping the prescription unchanged preserves existing reminder links and snoozes. A recheck date can be retained after it passes. If a second tab saves a newer version, compare both copies before replacing any unsaved local edits.
- **In Medicines**, use Today, Scheduled, Week or History. A reminder opens the exact entry. A ten-minute snooze changes the next alert only. Correct your own reports on the current revision from History. The doctor can inspect the changes. In **My profile**, choose English or Hindi reminders, the inbox, the private mail sink or both, and an optional quiet period in IST.
- **In Follow-ups**, patients can ask reception for help, choose a slot, decline or reopen an item. Staff can claim work, preview a reminder, send it to the patient's inbox and check for a response. If a linked appointment is cancelled, expires or is missed, the original task becomes available again. Staff can close work with a reason.
- **In Practice reports**, select the date range, inspect daily counts and download daily totals as CSV. Doctors see their own practice. Admins can narrow the report to one doctor. Clicking a day opens the appointment list for that service date. Use **Operations log** to find changes by action date, name or visit number.

## Try failures deliberately

| Exercise | What you should see |
| --- | --- |
| Two patients attempt one slot | One reservation wins. The second user must select a different time. |
| Choose **Test options → Declined** | The visit stays unconfirmed, with no receipt. The next attempt defaults to approval. Retry while the hold is valid. |
| Choose **Test options → Delayed confirmation** | Open **Payments → Review → Review payment**. Patient or admin can use **Check payment** on that visit. Settlement checks the original attempt and creates one receipt. |
| Reschedule and then cancel a paid visit before starting | The former slot is released. The receipt shows the full sandbox refund and the appointment stays in history. |
| Look for the appointment as a different doctor | That doctor has no access to the patient's visit. |
| Save a new draft after signing | The prior signed version stays visible until the amendment is signed. Earlier self-reports remain in history. |
| Disable reminders in the patient profile | Due doses remain in the tracker. Optional reminders are suppressed. |
| Ask the assistant for an unrelated clinical decision | The assistant limits its answers to supported record lookups. Manual care remains available during an assistant outage. |

Try **Appointments tomorrow** in the doctor workspace or **How much did I pay today?** as the patient. Appointment questions use the visit date. Money totals use the payment and refund dates on verified sandbox receipts, even if the appointment is on a different day. All dates use the clinic's clock in IST. Open the linked visits to inspect the supporting records.

## Integration limits

- [Document exchange](INTEROPERABILITY.md) lets the patient download an ABDM-profiled FHIR document or share a version in the clinic. Doctor and pharmacy workspaces include a separate RxNorm and DailyMed reference. ABHA and clinical drug interaction services are outside the demo.
- [Payments](PAYMENTS.md) use the local test ledger, built-in Stripe and Razorpay simulations, a reception record or optional external test adapters. No real funds move. **Mail** stays in a private SMTP capture service. Acceptance means the test mailbox accepted the message. It does not establish that anybody read it. There is no outbound email, SMS or OS push delivery.
- **Video** uses WebRTC with direct connections by default. Internet calls behind restrictive networks can require a reachable TURN server. The operator can set `HEALTHSYNC_ICE_SERVERS` to a JSON array of browser ICE server entries before starting Compose. For example, `[{"urls":"stun:stun.example.test:3478"}]` illustrates the format with a fictional address. TURN entries also require `username` and `credential`. These values are shared with room participants. Supply browser credentials only. No permanent relay is provisioned.
- [Assistance](AI_WORKFLOWS.md) uses local English speech recognition, topic matching, MiniLM search and extracts from the visit. Opt-in Gemini briefings can organize example staff work using aggregate counts. Answers link to authorized visits. It cannot diagnose, recommend treatment, prescribe, sign, charge or change appointments. A clinician must review the speech and note text.
- **Readiness** is limited to synthetic demonstrations. Trusted identity, audited operator access, privacy and clinical review, operational backups and external delivery and payment integrations all need further work before any real use.

For the verification sequence, service layout and API boundaries, see [Clinic structure and verification](CLINIC_STRUCTURE.md).
