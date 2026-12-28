# HealthSync outpatient clinic

One appointment connects three workspaces. A patient books a visit and receives a receipt. The assigned doctor meets the patient, signs the record and sets a follow-up. An administrator can resolve payment and scheduling issues without opening the consultation notes.

Use **fictional information only**. This is a single-practice sandbox in India Standard Time. All three sandbox roles share the same database, including changes made in earlier sessions. The [product proposal](PRODUCT_PLAN.md) covers a larger system. Laboratories, pharmacy fulfillment, inventory, inpatient care, insurance and cross-facility exchange are deferred. See [the implementation map](CLINIC_STRUCTURE.md) for the current boundaries.

## Get in

### On the configured server

Open **[HealthSync](https://iktaratech.com:9019/)** or go straight to **[Login](https://iktaratech.com:9019/login)**. Select **Sandbox**, choose a portal, enter the private clinic access code and choose **Open sandbox**. That tab does not need an email or password.

The operator can read the current code from `.clinic/code` in the project directory on the server. Keep it out of Git, logs and screenshots. The same code opens every example role, including Admin. Treat access to this instance as shared access to the whole demo.

| Sandbox portal | Example | Where to start |
| --- | --- | --- |
| Patient | Maya Shah | My records |
| Doctor | Dr. Aditi Rao by default | Clinical records |
| Admin | Vikram Das | Clinic operations |

Select the same clinician at booking and doctor login. Two other examples, Dr. Ishaan Mehta and Dr. Leela Nair, have independent schedules. Use **Demo guide** on a sandbox dashboard to open another role's login in a fresh tab. Each role signs in separately. Duplicating a signed-in tab can copy its session. The [MVP walkthrough](MVP_WALKTHROUGH.md) includes the expected handoffs.

The server uses a temporary self-signed certificate unless the operator supplies a trusted one. Browsers can display a trust warning or block camera and microphone access. Have the operator install a trusted certificate for regular remote use. The [local setup](#on-a-new-local-machine) is also available for testing.

### Where the examples appear

On first start, Compose gives the shared patient four completed visits and an upcoming appointment in the next available slot with Dr. Rao. All five have sandbox receipts. Each seeded visit is labelled **Fictional example**. The shared accounts can change these examples. Visit dates are relative to the original start and stay fixed across restarts.

- **Patient** — Open **More → My records** or use the phone menu. Search for `activity journal` to find two summaries. Choose **With prescriptions** for the one containing Example A, its reminder schedule and a follow-up. Use **Payments** for receipts and **Medicines** for the practice schedule.
- **Doctor** — Open **Clinical records**. Dr. Rao sees two of the four signed examples. Dr. Mehta and Dr. Nair each see one. Select the corresponding doctor on the sign-in page.
- **Admin** — Check appointments, payments and follow-ups. This role cannot open signed clinical notes.

If records look empty, first clear the filters. Registered patients see their own signed visits only. **Open demo patient login** opens the shared patient login in a separate tab and leaves your original session intact. See the [illustrated example](showcase/records-desktop.png).

### On a new local machine

From the repository root, use Docker with the Compose plugin. The first build needs internet access for the images, JavaScript and Python packages and the English speech model. No cloud API keys are needed.

~~~sh
docker compose up -d --build --wait
docker compose ps
curl --fail http://127.0.0.1:9019/api/health
~~~

Open [local login](http://127.0.0.1:9019/login). This configuration binds the app to IPv4 loopback, with no shared code. It should stay on the development machine. The default port is 9019. `HEALTHSYNC_PORT` changes the local binding. Use `docker compose stop` and `docker compose start` to stop and resume the stack. MongoDB stores records in the `appointments` named volume. Removing that volume deletes clinic data.

For a fresh local practice with the shared logins but no examples, run `HEALTHSYNC_SAMPLE_VISITS=false docker compose up -d --build --wait`. Keep that setting for later updates if you want the practice to remain empty. Changing the setting never removes saved visits. The loader skips the entire practice as soon as any patient has a visit.

### Update the domain deployment

On the configured host use the domain script for both initial setup and updates. Running the base Compose file alone changes the clinic back to the local configuration.

~~~sh
./scripts/domain.sh
docker compose -f compose.yaml -f compose.domain.yaml ps
curl --fail --cacert .clinic/tls/chain.pem https://iktaratech.com:9019/api/health
~~~

The script creates a private `.clinic` directory and generates a random code on first use. It reuses existing files. Place the certificate chain and matching private key for `iktaratech.com` at `.clinic/tls/chain.pem` and `.clinic/tls/key.pem`. With neither file present the script generates a temporary 30-day certificate. There is no automatic renewal. After replacing certificate files, validate and reload the gateway.

~~~sh
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -t
docker compose -f compose.yaml -f compose.domain.yaml exec -T gateway nginx -s reload
~~~

The gateway publishes TLS on port 9019 and forwards HTTP and WebSocket traffic to the app. MongoDB, Mailpit and the assistant have no published host ports. The public pages show only the example directory. Sandbox entry and new patient registration on the domain require the clinic code. Ordinary registered accounts use **Sign in**. Password reset emails for eligible registered accounts go to private Mailpit only.

## Try one complete visit

1. **Patient** • Choose **Book appointment**, select Dr. Aditi Rao, choose an available half-hour slot and enter a fictional reason. Reserve the appointment. The server looks up the fee and holds the slot for 15 minutes.
2. **Checkout** • Choose **Approved** and pay the displayed sandbox amount. Download the PDF receipt and check in. Refresh the tab to confirm the appointment is saved. A confirmed sandbox visit allows early check-in for the demo.
3. **Doctor** • Open Maya's appointment from the patient queue and choose **Start consultation**. Review the intake and any patient background shared through the visit. Saving a draft keeps it private to the assigned doctor.
4. **Both participants** • Choose **Join video**, run the camera and microphone check, then **Enter room**. Check for connected media at both ends. Try a visit message and mute. If needed use **Audio only**. Leaving the room keeps the consultation open.
5. **Optional transcript** • The patient chooses **Allow transcription**. While connected and in consultation, each participant can enable transcription for their own microphone. Use fictional English speech. The server processes audio chunks in memory and stores recognized text for the doctor. Withdrawing consent stops new transcript entries. Existing text remains in the visit.
6. **Doctor** • Try **Prepare draft**, review the excerpt and choose whether to add it. Enter a summary, instructions, an example medicine with times and duration, and a recheck date. Choose **Save draft**, **Review and sign**, then **Sign and release**. The patient can now see the signed revision. The sign-off records the doctor's identity and time within this app.
7. **Patient** • Open **My records** and download the visit PDF. In **Medicines**, use **Week** to inspect the schedule. A due dose allows **Taken**, **Skipped** or a ten-minute snooze. Check **History** after reporting a dose. Reminder preferences are in **My profile**. Open the visit and choose **Schedule recheck** to book a linked follow-up.
8. **Admin** • Review the same appointment, receipt, notification delivery and operations log. The admin view excludes the reason for the visit, notes, medication details, transcript and message bodies. Under **People**, add a fictional doctor and approve the account before testing its sign-in and practice hours.

Use **More** for additional pages on desktop. On phones use the menu at the top right. Light and dark themes persist across reloads. English and Hindi are available on the landing page, login and navigation. Parts of the signed-in workflow remain in English.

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
| Choose **Declined** | The visit stays unconfirmed, with no receipt. Retry while the hold is valid. |
| Choose **Delayed confirmation** | Payment stays under review. Patient or admin can use **Check payment** on that visit. Settlement checks the original attempt and creates one receipt. |
| Reschedule and then cancel a paid visit before starting | The former slot is released. The receipt shows the full sandbox refund and the appointment stays in history. |
| Look for the appointment as a different doctor | That doctor has no access to the patient's visit. |
| Save a new draft after signing | The prior signed version stays visible until the amendment is signed. Earlier self-reports remain in history. |
| Disable reminders in the patient profile | Due doses remain in the tracker. Optional reminders are suppressed. |
| Ask the assistant for an unrelated clinical decision | The assistant limits its answers to supported record lookups. Manual care remains available during an assistant outage. |

Try **Appointments tomorrow** in the doctor workspace or **How much did I pay today?** as the patient. Appointment questions use the visit date. Money totals use the payment and refund dates on verified sandbox receipts, even if the appointment is on a different day. All dates use the clinic's clock in IST. Open the linked visits to inspect the supporting records.

## Integration limits

- **Payments** use a local sandbox ledger. No real funds move. **Mail** stays in a private SMTP capture service. Acceptance means the test mailbox accepted the message. It does not establish that anybody read it. There is no outbound email, SMS or OS push delivery.
- **Video** uses WebRTC with direct connections by default. Internet calls behind restrictive networks can require a reachable TURN server. The operator can set `HEALTHSYNC_ICE_SERVERS` to a JSON array of browser ICE server entries before starting Compose. For example, `[{"urls":"stun:stun.example.test:3478"}]` illustrates the format with a fictional address. TURN entries also require `username` and `credential`. These values are shared with room participants. Supply browser credentials only. No permanent relay is provisioned.
- **Assistance** uses local English speech recognition, example-based question matching and extracts from the visit. Answers link to authorized visits. It cannot diagnose, recommend treatment, prescribe, sign, charge or change appointments. A clinician must review the speech and note text.
- **Readiness** is limited to synthetic demonstrations. Trusted identity, dedicated access per operator, privacy and clinical review, operational backups and external delivery and payment integrations all need further work before any real use.

For the verification sequence, service layout and API boundaries, see [Clinic structure and verification](CLINIC_STRUCTURE.md).
