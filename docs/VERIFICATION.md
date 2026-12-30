# HealthSync verification record

**30 December 2026** · [Video library and recording checks](clinic/watch/README.md) · [Illustrated guide](clinic/guide.pdf) · [Repeat the checks](CLINIC_STRUCTURE.md#repeatable-verification)

This report describes a personal project using synthetic records. It separates the automated tests, the checks performed against the configured domain and the integrations still requiring external acceptance.

## Automated checks

The full run of `./scripts/check.sh` passed **162 tests**. TypeScript and the Vite production build also succeeded.

| Runner | Passed | Scope |
| --- | ---: | --- |
| Python unittest | 6 | Local assistant routing, scheduling questions, quoted evidence and retrieval behavior |
| Node integration | 56 | Database state, role-specific responses, booking conflicts, incomplete payment records, assistant tools, amendments, handoffs, exchange, references and delivery |
| Vitest | 29 | Frontend units including intake document handling |
| Jest | 28 | Existing API compatibility checks |
| Playwright, shared clinic | 36 | Three fresh clinics ran 13, 14 and 9 tests, covering all five roles, booking recovery, visit-specific answers, video calls and the public walkthroughs |
| Playwright, individual accounts | 7 | Unpaid cancellation, lost replies on a phone, reception, Stripe return, Razorpay checkout and both local provider simulations |

The [checkout tests](../client/e2e-practice/payments.spec.ts) drop a reply after the server saves a payment and block the next visit refresh. The patient can recover the saved receipt with one payment submission. A separate [API test](../server/test/clinic.integration.js) removes the settlement result and payment time in turn. Each incomplete record holds the visit for review. Once the evidence is restored, reception and the patient see the same receipt number.

## Recording and deployment checks on 30 December

These checks are separate from the automated suite.

- Four isolated browser runs produced [62 observations](clinic/watch/proof.json). The full walkthrough and the shorter tour follow the same visit. Both ends of that call received 599 additional audio packets and decoded 179 additional video frames during the sampled interval. The separate [continuous recording](clinic/watch/HealthSync-Call-Proof.mp4) shows both screens in real time. Each browser decoded 839 remote frames and received 2,814 audio packets by the last connected sample. The [WebRTC readings](clinic/watch/call-stats.json) include elapsed times. Both runs used test media on one computer.
- All five MP4 files decoded from start to finish, with 28,650 frames, 61 chapter starts on keyframes and 298 English caption cues. Browser checks at 320, 390, 768, 1024, 1120 and 1440 pixels exercised playback, seeking, transcript search, caption download and chapter reload from an extracted copy and over HTTPS. All 36 hosted files matched the checksums. All five video range requests returned 206 and a missing video returned 404.
- In the hosted player, each of the 61 chapters opened at its expected time and copied the correct URL. All 298 transcript links matched the text and time in the catalog. The home page's video link remained visible and clickable at ten screen sizes in English and Hindi, in light and dark themes. The videos use English captions. The [room test](../client/e2e/room.spec.ts) verifies that the status reflects current occupancy after a participant leaves and the other person reloads the visit.
- A separate restart exercise passed the access check, recovered the original payment for review, reconciled it once and completed a visit while the assistant was unavailable.
- In another run, [the call check](../scripts/check-call.sh) restricted both browsers to a private TURN relay. Each browser selected a relay candidate and received video. The test removed the temporary relay after the call. Both browsers ran on one host.
- The clinic image update replaced only `SERV1163`. Both health endpoints responded. The other four containers and the `healthsync_appointments` database volume remained in place. With the configured certificate pinned, six browser sessions checked patients, doctors and administrators in both workspaces. The example patient opened a quoted instruction at its signed source. Both patient sessions selected an opening without creating a reservation.
- A separate copy of the deployed image ran against a disposable database. Three visits produced three receipts, including a retry after a decline. Quick pay, Card and UPI each completed a local refund. The final database showed three released slots, three successful settlements and one declined attempt. These were built-in simulations.

## Earlier verification

The following evidence comes from [29 December](https://github.com/himanshu-sharma-dev1/healthsync-app/commit/2452993b75350bcac4077eac39d193cecf47bf02) and the [earlier five-workspace build](https://github.com/himanshu-sharma-dev1/healthsync-app/commit/2dccdb8bf4937b7285b07a5869ab6011c0ee665d). See [checkout](PAYMENTS.md) for the current controls.

- **Restart and outage.** A disposable application and MongoDB restart preserved a delayed test transaction. Reconciliation succeeded on the original attempt. Manual care remained available when the assistant was unavailable.
- **Media relay.** A second run of the call journey forced both browser peers through a temporary TURN relay. The test checked the selected connection and incoming media. The relay was removed afterwards.
- **Responsive layout.** A browser sweep of 41 role and login pages at widths of 320, 375, 390, 768, 1024, 1140, 1280 and 1440 pixels found no unexpected horizontal overflow in 328 page-width combinations. The browser suite also exercises mobile navigation and the share dialog. This is a layout check, not a full accessibility audit.
- **Connected example.** A fresh database and separate browser sessions produced the [two-minute tour](clinic/HealthSync-five-workspaces.mp4). The recording follows an actual test reservation, delayed simulated Stripe payment, reconciliation, check-in, WebRTC, messaging, consent, synthetic speech, signing, laboratory release, partial pharmacy pickup, FHIR download, linked reminders and a return booking using the Razorpay simulation.
- **Model evaluation.** The running assistant matched 17 of 18 expected first results or abstentions with MiniLM plus keywords, versus 12 with keywords alone. All six no-match or advice cases returned no passages. The missed paraphrase was “walking to the office”. [These development examples](../ai-service/evaluate.py) are small and synthetic.
- **Document profiles.** Three exported documents from a test clinic and three separately downloaded through the deployed patient interface passed the HL7 validator against `ndhm.in#6.5.0` for FHIR R4. Each set had zero errors and zero warnings. Terminology checks were disabled. The [profile guide](INTEROPERABILITY.md#repeat-profile-validation) describes the informational MIME-type message and reproduction steps.

### Earlier domain checks

The update kept the five container names `SERV1161` through `SERV1165`, the existing database volume and the HTTPS gateway on port 9019. Both health paths returned OK. The main API reported individual accounts. The example API reported shared data. The five original example visit identifiers and statuses matched the pre-update snapshot.

The checkout update replaced only `SERV1163`. In the deployed browser, the patient’s receipt number matched the downloaded PDF at phone width. The administrator could inspect two payments under review without a second payment button or an early receipt. The individual patient account still had its own empty history. New payment and cancellation exercises used disposable databases. The broader observations below cover both releases.

| Check | Observed result |
| --- | --- |
| Shared identities | All 18 patient, 12 doctor and three staff profiles signed in. Each patient and doctor had at least one signed visit in scope. |
| Individual credentials | All 16 configured password accounts signed in. The two modes rejected each other's sessions. Sign-out invalidated the session. |
| Shared records | 51 appointments, 21 with signed records, 18 lab orders, 18 prescription lines and two payments under review at the time of inspection |
| Maya Shah | Five appointments, four signed visits, a prescription PDF containing the expected example, a linked reminder and a released report |
| Deployed video | Two separate Chromium sessions joined the same free room. Both received live audio and decoded video from browser test devices. |
| Local document search | “keeping a diary” returned two matching passages from Maya's four signed visits. The recorded search engine was MiniLM. |
| Optional Gemini demonstration | A doctor briefing completed two function calls with `gemini-3.5-flash-lite`. The service reported 403 tokens and 2,993 ms for this run. It showed three queues and opened a source. This is one observation, not a latency target. |
| Medicine references | Public lookups confirmed nine selected RxNorm identities. DailyMed returned three labels per identity. The deployed pharmacy view opened a reference with three label links. |
| Payment configuration | Built-in examples were enabled in both modes. External merchant checkouts were disabled. Controlled gateway responses and browser doubles covered the optional adapters. |

Shared records can change. The password patient and the shared example patient are separate identities even when their names match. See [where the examples appear](CLINIC.md#where-the-examples-appear) before assuming an empty account has lost data.

## What remains unverified

- **Payment providers.** No Stripe or Razorpay merchant transactions or real refunds were attempted. Live keys are rejected. External notification delivery, webhooks, accounting and settlement monitoring are outside this exercise.
- **External connectivity.** TLS was checked with the configured certificate pinned on the test host. The certificate is self-signed. No claim is made about browser trust, a particular Mac, a mobile network or restrictive NAT. A permanent TURN service is not configured.
- **Messages and reminders.** In-app changes, patient self-reports, reminders and the local Mailpit sink were exercised. Mailbox acceptance does not prove delivery to an outside address or that a person read a reminder.
- **Interoperability.** The downloads and local doctor share are separate from ABHA verification or a live ABDM exchange. No external network consent, registry, terminology service or provider certification was tested.
- **Clinical use.** This project has no clinical validation. No dosage calculation, drug interaction engine, emergency triage, autonomous prescribing or treatment recommendations are provided. Speech recognition used a synthetic English fixture. Real deployment would require independent clinical, operational, privacy and security assessment.

For implementation boundaries see [AI workflows](AI_WORKFLOWS.md), [payment verification](PAYMENTS.md) and [document exchange](INTEROPERABILITY.md).
