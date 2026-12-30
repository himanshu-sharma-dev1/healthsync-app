# Watch HealthSync

[Open the video library](https://iktaratech.com:9019/watch/) to follow a fictional patient from her first question through a confirmed return visit. The player opens without a clinic code. It never signs you in or changes a record.

**To watch offline**, keep this folder together and open [index.html](index.html) in a browser. For standalone playback, use the MP4 links below. The first four videos are narrated. The real-time call proof and AI walkthrough are silent with captions. The hosted clinic uses a self-signed certificate. If your device cannot verify the site, use a local copy of the videos.

| Video | Length | Scenes | What to look for | English captions |
| --- | ---: | ---: | --- | --- |
| [Product tour](HealthSync-Tour.mp4) | 4:17 | 12 | Follow Maya from her first question to a confirmed return visit. | [SRT](HealthSync-Tour.srt) · [VTT](HealthSync-Tour.vtt) |
| [Full walkthrough](HealthSync-Field-Guide.mp4) | 9:38 | 25 | See one visit through five accounts, including the lab and pharmacy. | [SRT](HealthSync-Field-Guide.srt) · [VTT](HealthSync-Field-Guide.vtt) |
| [Clinic checks](HealthSync-Clinic-Checks.mp4) | 3:31 | 11 | Watch the clinic respond to payment failures, changes and staff requests. | [SRT](HealthSync-Clinic-Checks.srt) · [VTT](HealthSync-Clinic-Checks.vtt) |
| [On a phone](HealthSync-Mobile.mp4) | 1:13 | 6 | Move a visit, export a calendar event and look up an earlier prescription. | [SRT](HealthSync-Mobile.srt) · [VTT](HealthSync-Mobile.vtt) |
| [Call proof](HealthSync-Call-Proof.mp4) | 1:12 | 7 | Two browsers on one host, in real time with WebRTC counters. Silent with captions. | [SRT](HealthSync-Call-Proof.srt) · [VTT](HealthSync-Call-Proof.vtt) |
| [AI in the clinic](HealthSync-AI.mp4) | 1:07 | 9 | [Watch bilingual questions, Gemini tool calls, resumable reviews and benchmarks](https://iktaratech.com:9019/watch/#ai). | [SRT](HealthSync-AI.srt) · [VTT](HealthSync-AI.vtt) |

## A few places to start

- **Patient experience.** [Review the reason for the visit](https://iktaratech.com:9019/watch/#guide/intake), [choose an available appointment](https://iktaratech.com:9019/watch/#guide/availability) and [find a highlighted record on a phone](https://iktaratech.com:9019/watch/#mobile/history).
- **Care team.** [Join the same room](https://iktaratech.com:9019/watch/#guide/video), [give and withdraw transcription consent](https://iktaratech.com:9019/watch/#guide/consent), then [review a note before signing](https://iktaratech.com:9019/watch/#guide/sign).
- **Reliability.** [Recover a lost payment reply](https://iktaratech.com:9019/watch/#checks/dropped). Compare what the patient sees with [a separate refund recorded by reception](https://iktaratech.com:9019/watch/#checks/cash-refund).
- **Local assistance.** [Open a quoted instruction at its source](https://iktaratech.com:9019/watch/#guide/plan), [send an unanswered question to the doctor](https://iktaratech.com:9019/watch/#guide/messages) and [review an outstanding follow-up](https://iktaratech.com:9019/watch/#guide/briefing).

Choose **Chapters** to search scene titles, roles and spoken text. Choose **Transcript** to jump to a specific sentence. With the time slider focused, use the left or right arrow to move five seconds. **Copy chapter link** shares the start of the current chapter when viewing online. In the example clinic, **Demo guide** opens the matching role in a separate tab.

## Two browsers, one call

[Watch the synchronized call](https://iktaratech.com:9019/watch/#call) or [download the silent MP4](HealthSync-Call-Proof.mp4). The frame on the left follows the patient and the one on the right follows the doctor. The colored bars report incoming video frames decoded and incoming audio packets received by each browser. They freeze at the last observed counts after the connection closes.

The [178 timestamped samples](call-stats.json) come from each peer connection's WebRTC statistics. Elapsed time starts at the first frame. By the last connected sample, each side had decoded 839 remote video frames and received 2,814 audio packets. These counts show delivery on this setup. They cannot establish how natural speech would sound, whether a physical device works or how the call performs across different networks.

## Evidence from the recordings

[Recording checks](proof.json) contains 62 observations from four isolated runs on 29–30 December 2026. An observation records a check made during capture. It does not measure test coverage. The product tour is a shorter cut of the first run. The last recording shows both sides of a separate call with no time cuts.

| Recording | Checks | Examples |
| --- | ---: | --- |
| Full walkthrough | 30 | A pending card payment produced no receipt. Reception confirmed the original attempt. Both browsers received WebRTC audio and decoded video. The patient saw signed instructions, reviewed results and both pickups. A linked return visit was confirmed once. |
| Clinic checks | 14 | Quick pay survived a lost reply. A decline allowed a retry. A delayed UPI attempt stayed under review after reload. Staff approval, suspension and restoration changed access. |
| On a phone | 6 | The appointment kept its original receipt when moved. The calendar file omitted the intake. A patient-reported reminder persisted. Preparing another booking created no reservation. |
| Call proof | 12 | Both participants saw the other's microphone or camera change, received two-way chat and lost transcription controls when consent was withdrawn. Both messages persisted after exit. |

The first walkthrough's [receipt](receipt-example.pdf) and [prescription](prescription-example.pdf) carry the same fictional visit reference. The [CSV](clinic-totals.csv) reports daily clinic totals across the selected dates. It uses normalized line endings. A receipt records the day of payment, which can precede the scheduled visit. Dates in the product use India Standard Time.

The screen recordings use HealthSync's browser interface, API, local assistant and temporary databases. They omit credential entry. The narrated edits shorten waits and hold some views for reading. The four voiceovers were generated with Sound. The two-browser proof keeps the original elapsed time. Its counters and pointer overlays come from records of that run. All five MP4s include visible captions and chapter markers. [SHA256SUMS](SHA256SUMS) covers the files in this folder.

**Scope.** The examples use fictional records, simulated Stripe and Razorpay payments, and the clinic's own test ledger. Two Chromium processes on one computer exchanged test camera tracks, a synthetic screen share and recorded test speech. A 390 × 844 browser viewport supplied the phone recording. No money moved. Physical devices on separate networks and clinical validation remain outside this demonstration. The example clinic permits early check-in and signing so the whole sequence can be viewed in one sitting.

## Chapter index

Times below show the start rounded down to the second. Each link opens the corresponding chapter in the hosted player.

### Product tour

| Start | Chapter | Who | Action |
| ---: | --- | --- | --- |
| 0:00 | [Meet Maya](https://iktaratech.com:9019/watch/#tour/patient) | Patient | Start from the patient account in the example clinic. |
| 0:20 | [Find a time](https://iktaratech.com:9019/watch/#tour/intake) | Patient | Review the intake and reserve an opening using the local assistant. |
| 0:39 | [One payment](https://iktaratech.com:9019/watch/#tour/admin) | Patient, Reception | Resolve a late response and see the receipt in Maya’s account. |
| 0:56 | [Check in](https://iktaratech.com:9019/watch/#tour/arrival) | Patient, Reception | Watch a confirmed visit move to the waiting list. |
| 1:11 | [Join a video visit](https://iktaratech.com:9019/watch/#tour/video) | Patient, Doctor | Connect a patient and doctor in two browsers. |
| 1:28 | [Visit messages](https://iktaratech.com:9019/watch/#tour/chat) | Patient, Doctor | Exchange messages during the call. |
| 1:39 | [Review and sign](https://iktaratech.com:9019/watch/#tour/doctor) | Doctor | Edit assisted notes and release the signed prescription. |
| 1:53 | [The care plan](https://iktaratech.com:9019/watch/#tour/plan) | Patient | Download the prescription and verify an answer against its source. |
| 2:19 | [Medicine reminders](https://iktaratech.com:9019/watch/#tour/reminders) | Patient, Doctor | Inspect and correct a reminder log. |
| 2:52 | [Request a follow-up](https://iktaratech.com:9019/watch/#tour/help) | Patient | Ask the clinic for help with the next booking. |
| 3:07 | [The clinic briefing](https://iktaratech.com:9019/watch/#tour/briefing) | Reception | Find the request, assign it and invite Maya to choose her time. |
| 3:37 | [The return visit](https://iktaratech.com:9019/watch/#tour/return) | Patient | Choose the next appointment, simulate UPI and follow the link back. |

### Full walkthrough

| Start | Chapter | Who | Action |
| ---: | --- | --- | --- |
| 0:00 | [Meet Maya](https://iktaratech.com:9019/watch/#guide/patient) | Patient | Open the fictional patient workspace and find the next action. |
| 0:20 | [Prepare a visit](https://iktaratech.com:9019/watch/#guide/intake) | Patient | Check a highlighted phrase and add a question before sharing. |
| 0:33 | [Find a doctor](https://iktaratech.com:9019/watch/#guide/availability) | Patient | Ask about tomorrow, narrow by doctor and hold a time for 15 minutes. |
| 1:07 | [A delayed payment](https://iktaratech.com:9019/watch/#guide/card) | Patient | Choose the simulated card and see why another attempt is blocked. |
| 1:20 | [Recover the receipt](https://iktaratech.com:9019/watch/#guide/admin) | Reception, Patient | Find the right visit by time, verify the first attempt and download one receipt. |
| 1:45 | [Share a document](https://iktaratech.com:9019/watch/#guide/share-file) | Patient | Review a sample PDF locally and choose whether to share it. |
| 2:04 | [Check in](https://iktaratech.com:9019/watch/#guide/arrival) | Patient, Reception | See the patient arrive in the reception queue. |
| 2:18 | [The doctor’s queue](https://iktaratech.com:9019/watch/#guide/doctor) | Doctor | Open the same visit, its original note and shared journal. |
| 2:36 | [Join a video visit](https://iktaratech.com:9019/watch/#guide/video) | Patient, Doctor | Check devices and connect two browsers using test cameras. |
| 2:53 | [Call controls](https://iktaratech.com:9019/watch/#guide/privacy) | Patient, Doctor | Mute, pause video and share a sample screen. |
| 3:23 | [Visit messages](https://iktaratech.com:9019/watch/#guide/chat) | Patient, Doctor | Send and receive messages while the video connection stays open. |
| 3:34 | [Transcript consent](https://iktaratech.com:9019/watch/#guide/consent) | Patient, Doctor | Grant consent, transcribe a recorded phrase and withdraw permission. |
| 4:05 | [Prepare the notes](https://iktaratech.com:9019/watch/#guide/notes) | Doctor | Check the sources in a local draft and edit the summary and instructions. |
| 4:37 | [Review and sign](https://iktaratech.com:9019/watch/#guide/sign) | Doctor | Save a private draft, review prescription flags and sign the visit. |
| 5:10 | [Read the care plan](https://iktaratech.com:9019/watch/#guide/plan) | Patient | Download the prescription and jump from an answer to the signed line. |
| 5:36 | [Ask the doctor](https://iktaratech.com:9019/watch/#guide/messages) | Patient, Doctor | Review a suggested message before sending and see the doctor reply. |
| 6:01 | [Medicine reminders](https://iktaratech.com:9019/watch/#guide/reminders) | Patient, Doctor | View the prescription, snooze a reminder and correct a log entry. |
| 6:34 | [Laboratory order](https://iktaratech.com:9019/watch/#guide/lab) | Doctor, Laboratory, Patient | Collect a fictional sample, verify the report and check patient visibility. |
| 7:03 | [Review the result](https://iktaratech.com:9019/watch/#guide/release) | Doctor, Patient | Use the doctor briefing and release a reviewed report to Maya. |
| 7:19 | [Pharmacy pickup](https://iktaratech.com:9019/watch/#guide/pharmacy) | Pharmacy, Patient | Record one unit and finish the remaining three after a reload. |
| 7:48 | [Request a return visit](https://iktaratech.com:9019/watch/#guide/help) | Patient | Ask for booking help from the signed follow-up. |
| 8:03 | [The clinic briefing](https://iktaratech.com:9019/watch/#guide/briefing) | Reception | Find the request, assign an owner and check the queue after sending an invitation. |
| 8:33 | [Book a follow-up](https://iktaratech.com:9019/watch/#guide/rebook) | Patient | Return to the suggested doctor and date, choose a time and simulate UPI. |
| 8:56 | [Clinic reports](https://iktaratech.com:9019/watch/#guide/reports) | Reception | Export daily totals for one doctor and inspect the matching visits. |
| 9:20 | [Back to the first visit](https://iktaratech.com:9019/watch/#guide/linked) | Patient | Open the second appointment directly from the signed visit. |

### Clinic checks

| Start | Chapter | Who | Action |
| ---: | --- | --- | --- |
| 0:00 | [A personal booking](https://iktaratech.com:9019/watch/#checks/reservation) | Patient | Reserve a time in a fresh personal clinic with built-in test payments. |
| 0:15 | [A lost response](https://iktaratech.com:9019/watch/#checks/dropped) | Patient | Drop a Quick pay reply after the server saves it. Check payment once and recover the same receipt. |
| 0:40 | [A declined card](https://iktaratech.com:9019/watch/#checks/decline) | Patient | Simulate a Stripe decline, keep the slot and retry on the same visit. |
| 1:05 | [Pending UPI](https://iktaratech.com:9019/watch/#checks/pending) | Patient | Find a delayed Razorpay simulation in Payments and verify the original attempt. |
| 1:34 | [Cancel and refund](https://iktaratech.com:9019/watch/#checks/refund) | Patient | Cancel a paid booking and confirm that the original receipt now shows zero net paid. |
| 1:51 | [Pay at reception](https://iktaratech.com:9019/watch/#checks/cash) | Patient, Reception | Keep a balance due until the receptionist records a cash collection. |
| 2:14 | [A refund request](https://iktaratech.com:9019/watch/#checks/cash-refund) | Patient, Reception | Request cancellation as a patient and verify the return separately at reception. |
| 2:32 | [Trace a refund](https://iktaratech.com:9019/watch/#checks/audit) | Reception | Search the operations log and follow the refund to the right visit. |
| 2:48 | [Doctor approval](https://iktaratech.com:9019/watch/#checks/approve) | Reception, Patient | Check visibility before approval, then activate a doctor. |
| 3:00 | [Working hours](https://iktaratech.com:9019/watch/#checks/hours) | Doctor, Patient | Set hours and see the booking limits and fee on the patient side. |
| 3:14 | [Account access](https://iktaratech.com:9019/watch/#checks/suspend) | Reception, Patient | Suspend and restore a doctor, checking the directory after each change. |

### On a phone

| Start | Chapter | Who | Action |
| ---: | --- | --- | --- |
| 0:00 | [Choose another time](https://iktaratech.com:9019/watch/#mobile/move) | Patient | Change a paid appointment without paying again. |
| 0:13 | [Save to calendar](https://iktaratech.com:9019/watch/#mobile/calendar) | Patient | Download the rescheduled time without sharing private intake. |
| 0:25 | [Search signed records](https://iktaratech.com:9019/watch/#mobile/history) | Patient | Find a journal entry and return to the signed visit. |
| 0:34 | [Check the prescription](https://iktaratech.com:9019/watch/#mobile/source) | Patient | Follow a quoted answer to the original record. |
| 0:47 | [Report a reminder](https://iktaratech.com:9019/watch/#mobile/log) | Patient | Check the saved entry after reloading the page. |
| 0:58 | [Prepare a follow-up](https://iktaratech.com:9019/watch/#mobile/recheck) | Patient | Review the suggested date and available times before booking. |

### Call proof

| Start | Chapter | Who | Action |
| ---: | --- | --- | --- |
| 0:00 | [Two browsers](https://iktaratech.com:9019/watch/#call/preview) | Patient, Doctor | Check both test cameras, then watch the patient and doctor enter. |
| 0:08 | [Connected media](https://iktaratech.com:9019/watch/#call/received) | Patient, Doctor | Read the incoming frames and audio packets below each name. |
| 0:13 | [Privacy controls](https://iktaratech.com:9019/watch/#call/mute) | Patient, Doctor | Check each microphone and camera change in the other browser. |
| 0:24 | [Chat in the room](https://iktaratech.com:9019/watch/#call/chat) | Patient, Doctor | Follow a patient message and reply between the two accounts. |
| 0:38 | [Transcript consent](https://iktaratech.com:9019/watch/#call/consent) | Patient, Doctor | The patient permits the local transcription of a test recording. |
| 0:57 | [Withdraw consent](https://iktaratech.com:9019/watch/#call/withdraw) | Patient, Doctor | Both participants lose the transcription controls. |
| 1:00 | [Leave the call](https://iktaratech.com:9019/watch/#call/leave) | Patient, Doctor | Watch the room empty and confirm the appointment stays open. |
