# Clinic structure and verification

Read [the clinic guide](CLINIC.md) for access and [the walkthrough](MVP_WALKTHROUGH.md) to try the five roles. This document maps the running code. The older [engineering plan](ENGINEERING_PLAN.md) covers the longer roadmap.

## First delivery priorities

| Order | User outcome | Evidence to check |
| --- | --- | --- |
| 1 | Open a consistent clinic from independent browsers | Code-gated examples on the domain, patient registration, server sessions and persisted visits after restart |
| 2 | Reserve a real opening and settle a sandbox payment | One winner in a slot race, canonical fee, stable request retry, declined and uncertain outcomes, one reconciled receipt |
| 3 | Meet the assigned doctor | Check-in, preview, two connected media streams, a message, withdrawal of speech consent and leaving the room |
| 4 | Sign a visit and follow it through | Private draft, signed PDF, revised schedule, preserved reported doses and linked recheck |
| 5 | Make the practice manageable | Approval, practice hours, fee changes, payment review, delivery status and a limited admin timeline |
| 6 | Assist each role without blocking manual work | Record links restricted to the signed-in role, reviewable excerpts, local transcription and an assistant outage test |

## How a visit moves through the application

~~~mermaid
flowchart LR
  Patient[Patient] --> UI[React portals]
  Doctor[Assigned doctor] --> UI
  Admin[Administrator] --> UI
  Lab[Laboratory] --> UI
  Pharmacy[Pharmacy] --> UI
  UI -->|HTTP and Socket.IO| API[Express clinic]
  API -->|Role-scoped reads and commands| DB[(MongoDB)]
  API -->|Question or consented input| AI[Local Python assistant]
  API -->|Opt-in fictional worklist counts| Gemini[Gemini Flash-Lite]
  API -->|Optional orders and verification| Test[Stripe and Razorpay test adapters]
  API -->|Selected public product IDs| RX[RxNorm and DailyMed]
  API -->|Signed FHIR documents| UI
  API -->|Queued test mail| Mail[Mailpit]
  Patient <-->|WebRTC media| Doctor
~~~

The production build serves one React application from Express. The domain profile places nginx in front of it. The API owns permissions, workflow state and appointment data. React Query refreshes the current user's visit list and inbox. The room uses Socket.IO for signaling. Video and audio travel through WebRTC. The optional transcript takes a separate path to the assistant.

### Deployment boundaries

The domain profile keeps the original service names, images and the `healthsync_appointments` volume. It adds an isolated example process inside the existing clinic container.

| Container | Service | Responsibility |
| --- | --- | --- |
| SERV1161 | db | MongoDB 7.0 on the internal records network. Separate databases for the two sign-in modes |
| SERV1162 | mail | Mailpit test mailbox, no published port |
| SERV1163 | clinic | `serv1163:1.0.0` serves the React build and starts both Express processes in the domain profile |
| SERV1164 | assistant | `serv1164:1.0.0` serves local topic matching, MiniLM retrieval, excerpt selection and speech |
| SERV1165 | gateway | nginx terminates HTTPS on port 9019 and routes API and signaling connections |

- **Individual accounts** use `/api` and `/socket.io` on port 5001 inside the clinic container. They connect to `healthsync_practice`. Account initialization inserts missing configured identities and leaves existing passwords alone.
- **Shared examples** use `/demo/api` and `/demo/socket.io` on port 5002. They retain the original `healthsync_clinic` database. Each process owns its session collection, connection, timer and video rooms. A token from one database is invalid in the other.
- **Local Compose** runs only the example service on loopback with the ordinary `/api` and `/socket.io` paths. The [domain setup](CLINIC.md#update-the-domain-deployment) uses both Compose files.
- **Compatibility** is additive. New order and handoff arrays default to empty. A missing payment method on an older test receipt identifies the local ledger. No volume replacement or bulk migration is required. To recover a failed rollout, keep the volume, private files and database names intact, check both health paths, redeploy a compatible revision and recheck before retrying outstanding transactions. An older three-role build cannot manage the additional worklists.

### Source map

| Path | Responsibility |
| --- | --- |
| `client/index.html` and `client/src/clinic/main.tsx` | Active entry, session, route selection, responsive header, sign-out and application state |
| `client/src/clinic/FrontDesk.tsx`, `Welcome.tsx`, `Preferences.tsx` and `ui.tsx` | Original illustrations, landing page, directory, login, theme, navigation language and shared components |
| `client/src/clinic/Navigation.tsx`, `workspace.css`, `features/Today.tsx` and `features/StartVisit.tsx` | Five navigation areas, phone dock, next action, local intake review and the prefilled booking |
| `client/src/clinic/features/Care.tsx`, `Briefing.tsx` and `Highlight.tsx` | Worklists, role-specific links, briefing steps, pre-sign findings and literal search marks |
| `client/src/clinic/portals/` | Home and arrival queue, reception, practice reports, accounts, profile and delivery controls |
| `client/src/clinic/features/Booking.tsx`, `Checkout.tsx`, `Billing.tsx` and `Visit.tsx` | Reservations, sandbox settlement, refunds, appointment progress and doctor editor |
| `client/src/clinic/features/VisitPreparation.tsx`, `VisitDocument.tsx` and `intakeDocument.ts` | Intake changes, calendar export, browser-only PDF and text extraction, review and sharing |
| `client/src/clinic/features/Call.tsx`, `MediaRoom.ts` and `Messages.tsx` | Device preview, media lifecycle, transcript controls, visit messages and inbox |
| `client/src/clinic/features/History.tsx`, `Documents.ts`, `Medicines.tsx` and `FollowUps.tsx` | Searchable history, revision-aware PDF exports, dose reporting and recheck coordination |
| `client/src/clinic/features/Patients.tsx` and `ConsultationBrief.tsx` | Doctor-scoped search, earlier signed notes, active visits, directions, rechecks and links to outstanding work |
| `client/src/clinic/features/Exchange.tsx` and `DrugReference.tsx` | Document export, timed access, shared reader and the independent public US product reference |
| `client/src/clinic/features/OpeningAssistant.tsx`, `Aftercare.tsx` and `AskVisit.tsx` | Scheduling suggestions, signed care plan, quoted instructions and an editable handoff to the doctor |
| `client/src/clinic/features/SandboxGuide.tsx` | Role-specific demo steps, separate sign-in links and relevant walkthrough chapters |
| `docs/clinic/watch/` | Self-contained HTML player, four narrated recordings, a synchronized two-browser call, captions and fictional visit examples. Express serves this folder at `/watch/`. It also works from disk. |
| `server/src/index.js` and `server/src/clinic/app.js` | Process startup, MongoDB, Express and WebSocket lifecycle, static front end and five-second worker |
| `server/src/clinic/identity.js`, `administration.js` and `server/src/models/User.js` | Accounts, demo identities, profile, sessions, access changes and practice details |
| `server/src/clinic/samples.js` | One-time demo population, signed history, handoffs, practice reminders and local payments |
| `server/src/clinic/visits.js` and `care-schema.js` | Visit document, active-slot constraints, projection for each role, event history and follow-up links |
| `server/src/clinic/scheduling.js` and `billing.js` | Availability, booking, holds, arrival, missed visits, payment attempts, receipts, refunds and cancellations |
| `server/src/clinic/desk.js`, `razorpay.js` and `client/src/clinic/features/razorpay.ts` | Collection records, test orders, signature checks, payment reads and recovery |
| `server/src/clinic/stripe.js`, `payment-evidence.js` and `payment-examples.js` | Stripe Checkout, transaction checks shared with the simulations and isolated local fixtures |
| `server/src/clinic/agent.js`, `gemini.js`, `briefing-history.js` and `review.js` | Read-only worklists, optional planning, run metrics, intake prompts, visit preparation and pre-sign checks |
| `server/src/clinic/exchange.js`, `fhir.js` and `references.js` | Scoped grants and downloads, document generation and reference lookup using fixed public product IDs |
| `server/src/clinic/continuity.js` and `dispensing.js` | Lab status and report versions, release, signed balances and handoff history |
| `server/src/clinic/rooms.js`, `records.js` and `assistant.js` | Room admission, participant messaging, draft revision checks, releases, dose reports and constrained assistant tools |
| `server/src/clinic/follow-ups.js` and `reports.js` | Derivation of open work, linked appointments, outreach transitions and scoped daily totals |
| `server/src/clinic/notifications.js`, `reminders.js`, `mail.js` and `deliveries.js` | In-app alerts, read markers, language and quiet hours, delivery outbox, SMTP and operator retries |
| `ai-service/` | FastAPI endpoints for question matching, exact passages from signed records, draft excerpts and local speech recognition |
| `compose.yaml`, `compose.domain.yaml` and `infrastructure/domain.conf` | Local services, optional HTTPS gateway and persistent storage |

The original React pages and the previous server entry at `server/src/prototype.js` remain available for comparison. The clinic entry does not mount the prototype's payment, demo-success or consultation routes. Use a dedicated clinic database. There is no automatic import of prototype data.

## Data ownership and failure behavior

Examples require both `CLINIC_SANDBOX` and `CLINIC_SAMPLE_VISITS`. The loader fills a fresh practice or adds missing personas and the expanded sample set to the original example-only clinic. It skips the visit backfill if ordinary bookings exist or expansion has already run. The original visit identities, signatures and receipts stay in place. One reviewed example report is linked to Maya's original review if it is still at its first revision with no tests. The app marks these visits as fictional. Counts come from MongoDB.

- **Test results** • A doctor orders against a scoped visit. The laboratory handles collection, processing and verification. Only the assigned doctor releases a report. An amendment increments its version and requires review. Patients receive released versions only.
- **Prescription handoff** • Only the latest signed lines enter the queue. An explicit unit count, a request ID and the stored visit version guard the balance under retries or conflicting tabs. A line is matched by normalized name, start date and ordered set of times. Wording-only changes keep prior handoffs. A change to that identity creates a separate balance. This is a teaching model for a single practice.
- **Alternative payments** • See [the payment state map](PAYMENTS.md). A desk reservation stays due until a collection reference is recorded. A gateway callback needs an authenticated provider read before signing off on payment.
- **Identity** • A sandbox role opens a seeded example account. Newly registered users are patients. An administrator creates and approves doctors. Server sessions expire after 12 hours. The browser holds the session in tab storage. Theme and navigation language persist in local storage. A doctor can move between the visit and room while editing. Save the draft to persist it across a refresh.
- **Booking** • An active reservation constrains both doctor and patient at a start time through two unique indexes. Each patient booking request carries a unique reference. Repeating the reference with different data fails. The server uses the approved doctor's schedule and snapshots the specialty and price. Fees on visits are in paise. Dates and slots are interpreted in Asia/Kolkata. A user can book up to 90 days out.
- **Checkout** • The server records a pending review before dispatching the local attempt. The separate `SandboxCharge` record must match the attempt, appointment, provider, amount and currency. Confirmation requires a settled result and payment time. A delayed response leaves the slot in review. Reconciliation reads that attempt again. Missing evidence keeps the payment under review. If the browser cannot refresh the reserved visit, it hides the payment controls until it can read the current state. The ordinary 15-minute expiry only releases unpaid holds in pending or failed states. A paid cancellation checks the original charge and records the sandbox refund on the visit.
- **Consultation** • Check-in adds an arrival timestamp. Starting the consultation is an explicit doctor action. One patient and one assigned clinician may join an eligible room. Leaving or losing a connection does not sign or finish a visit. The app keeps room presence in one process. A browser reconnect must establish media again.
- **Notes and reminders** • Draft changes use a revision check. Signing releases a new version, closes the room and computes the schedule. Amendments preserve previous signatures and self-reports. At most 1,200 upcoming dose times can be created per signing. Scheduled doses can be reported only once due. Taking or skipping a dose records the patient's own report. A linked recheck is reserved separately. Cancelling it makes the original follow-up available to book again.
- **Corrections** • `NotePreview.tsx` displays changes and lets clinicians compare their local copy with the latest server version. The server checks the revision on save and signature. If the prescription is unchanged, pending entries retain their identifiers, times and reminder state. Previously reported entries retain their signed revision. An unchanged prior recheck date is valid on a correction. A new recheck must be today or later.
- **Communication** • The delivery outbox lives with the visit. Before sending, the worker rechecks the current appointment, dose or follow-up and the patient's preference. A stale queued reminder can be cancelled. A definite connection refusal has bounded retries. Ambiguous or stalled delivery goes to review. An administrator can request a retry. SMTP acceptance, reading an in-app alert and reporting a dose are separate events.
- **Role boundaries** • Each request resolves the current user. Patient views include their signed records. The assigned doctor may also see a working draft, the permitted patient background and transcript. Admins receive a limited operational view including identity, dates, price, payment state, receipt and event history. The admin API excludes the clinical record, conversation and transcription contents.
- **Reception and intake** • Reception uses an admin account and the ordinary reservation flow. Patients add the reason and optionally share one reviewed document before the consultation starts. Only the reviewed text and fields are persisted. Removal checks the filing timestamp. That attachment stays out of assistant inputs, receipts and calendar events.
- **Follow-up queue** • A signed recheck or a missed visit can have a booking request, staff owner, invitation or closure reason. The linked appointment takes precedence while active. A cancelled, missed or expired linked reservation returns the original item to the queue. Staff coordinate using scheduling data only.
- **Export and reporting** • The client fetches the visit again before exporting its receipt, summary or prescription. A replaced revision is available only as a marked historical summary. Reports group appointments by service date, receipts and refunds by transaction date, and open follow-ups by the requested date. Waiting time uses arrivals with a recorded start. The missed-visit rate divides missed visits by completed plus missed visits. Empty denominators stay unavailable.

## Selected HTTP operations

Paths are relative to `/api` or `/demo/api` on the domain. Most writes require an authenticated session. The UI is the reference client. See `server/src/clinic/common.js` for validation and error handling.

| Area | Operations |
| --- | --- |
| Service and identity | `GET /health`, `GET /config`, `GET /directory`, `POST /auth/demo`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/profile`, `PUT /auth/password`, `POST /auth/logout` |
| Availability and booking | `GET /doctors`, `GET /doctors/:id/availability?date=YYYY-MM-DD`, `GET /appointments`, `POST /appointments`, `GET /appointments/:id` |
| Visit changes | Under `/appointments/:id` use PATCH for `/reschedule` or `/cancel` and POST for `/pay`, `/reconcile`, `/check-in`, `/missed` or `/start` |
| Patient preparation and outreach | Under `/appointments/:id` use PATCH for `/intake`, POST or DELETE for `/preparation` and POST for `/outreach` |
| Encounter and communication | Under `/appointments/:id` use GET for `/background` and POST for `/history-search`, `/draft`, `/sign`, `/dose`, `/dose-correction`, `/messages`, `/consent`, `/speech` or `/prepare` |
| Rooms and lookup | `POST /video/create-room`, `GET /video/room/:id`, `GET /video/presence`, `GET /ai/status`, `POST /ai/chat` |
| Practice | `GET /admin`, `POST /admin/patients`, `POST /admin/doctors`, `PATCH /admin/users/:id`, `PUT /admin/doctors/:id`, `PUT /doctors/:id/hours`, `GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD` with optional `doctorId` |
| Individual reception | Under `/appointments/:id` use POST for `/at-desk`, `/collection`, `/refund-request` and `/refund` |
| Razorpay Test Mode | Under `/appointments/:id` use POST for `/checkout`, `/checkout/verify`, `/checkout/recover` and `/checkout/abandon` |
| Stripe Test Mode | Under `/appointments/:id` use POST for `/stripe`, `/stripe/recover` and `/stripe/abandon` |
| FHIR and grants | Under `/exchange/:id` use GET for the index or `/documents/:key` and POST for `/grants` or `/grants/:grant/revoke` |
| Shared reader | `GET /exchange/incoming`, `POST /exchange/incoming/:grant/open` |
| Medicine sources | `GET /reference/medicines`, `GET /reference/medicines/:code` |
| Handoffs | `GET /care`, `POST /care/:id/orders`, `POST /care/:id/orders/:order`, `POST /care/:id/medicines` |
| Review tools | `POST /agent/intake`, `POST /agent/briefing`, `GET /agent/runs`, `GET /agent/visit/:id/brief`, `GET /agent/visit/:id/review`, `POST /ai/records/search` |
| Delivery | `GET /notifications`, `POST /notifications/read`, `GET /admin/deliveries`, `POST /admin/deliveries/:id/retry` |

## Assistant boundary

The [AI workflow guide](AI_WORKFLOWS.md) describes the optional two-step staff planner and the local checks. The Python service chooses a supported topic by comparing English terms with example questions. Node checks the topic against the user's permitted tools and queries scoped visit data. Answers include links to matching visits. Draft preparation extracts text from intake and transcript for review. Gemini is optional, restricted to the sample staff tool flow and disabled for password accounts.

The patient can search the latest signed summary and instructions for up to 20 of their own visits. The assistant uses a single local MiniLM encoder and keyword matches. It keeps no persistent vector index. For a return visit, doctor history search ranks passages from up to 20 prior signed visits shared by that patient and doctor. The API checks each returned passage against its source before displaying it. A private draft and another doctor's notes are outside this search. Message questions use sender and time to find threads awaiting a response. The text of the conversation is excluded from the assistant. Manual record lookup and editing stay available if the Python service is down.

The assistant image downloads the [small English Vosk model](https://alphacephei.com/vosk/models) at build time. `ai-service/model.py` checks the archive against a pinned checksum. The browser worklet sends 16 kHz mono PCM in eight-second chunks. The server checks patient consent and consultation state before processing and again before saving text. Transcripts are fallible. The doctor reviews them before choosing any excerpt to include.

## Repeatable verification

Run from the repository root on a Linux Docker host with Node 22, npm, Python 3 and a running Compose stack. The scripts use container addresses on Docker bridge networks. Install Chromium prerequisites as appropriate for the test host.

~~~sh
(cd server && npm ci)
(cd client && npm ci && npx playwright install --with-deps chromium --only-shell)
./scripts/check.sh
(cd server && node test/persistence.js)
./scripts/check-call.sh
~~~

- `check.sh` runs the Python tests, clinic API integration tests, existing frontend tests, TypeScript checks, Vite build, legacy API compatibility tests and Chromium journeys. The server and browser tests create uniquely named test databases and drop only their own databases on normal exit. Synthetic delivery tests use the configured mail sink. The legacy status-code checks alone cannot verify a payment or a video stream.
- `server/test/samples.integration.js` checks both startup switches, signed records, doctor and admin visibility, an empty personal account, slot release, a refund and restart persistence. `client/e2e/history.spec.ts` checks the separate demo tab, the transition from empty to signed history, result counts, filters and links to the original visit.
- `server/test/continuity.integration.js` and `client/e2e/journey.spec.ts` check intake, signed schedules, release boundaries, corrections, balances and role isolation. `server/test/agent.integration.js` checks briefing inputs, clinician scope, local fallback and source links.
- `server/test/practice.integration.js` and `client/e2e-practice/payments.spec.ts` check password accounts, built-in provider simulations, reception collection, refunds, the Stripe redirect and the Razorpay callback using controlled responses. The test adapters and browser doubles are excluded from the built image.
- `server/test/exchange.integration.js` and `client/e2e/exchange.spec.ts` check document structure, access, expiry, amendment and revocation. [Run the profile validator](INTEROPERABILITY.md#repeat-profile-validation) separately. `server/test/references.integration.js` and `client/e2e/references.spec.ts` check the public lookup and continuity of the doctor's draft.
- `docker compose exec -T assistant python evaluate.py` compares local retrieval with keyword search. The [verification report](VERIFICATION.md) distinguishes these fixtures from the deployed browser checks.
- `server/test/persistence.js` starts a disposable MongoDB container on its own internal network. It exercises code-gated entry, restarts the app and database during an uncertain payment, reconciles it after restart and tests manual care with the assistant unavailable. It leaves the running Compose database alone.
- `check-call.sh` needs a built client. It starts a disposable coturn container without publishing ports, requires relay candidates in both browsers and verifies selected connection statistics and received video. The ordinary browser test uses direct local candidates. Both use simulated Chromium devices. Run these checks sequentially so they do not share Playwright output files.
- `client/e2e/tour.spec.ts` plays the public videos in Chromium, follows the five example role links, checks partial downloads, jumps through the transcript and reads the sample documents. The server returns 404 for missing media. Run `cd docs/clinic/watch && sha256sum --check SHA256SUMS` on Linux to compare local copies with the published checksums.

Use `TEST_MONGO`, `TEST_ASSISTANT` and `TEST_SMTP` to point tests at a dedicated test stack when needed. On platforms without access to Docker bridge addresses use a Linux test host. Never point the scripts at production infrastructure.

The Chromium microphone fixture at `client/e2e/fixtures/appointment.wav` is synthetic English speech generated for this test with eSpeak. It says “My next appointment is tomorrow morning.” The test checks that the consenting patient's speech produces recognizable words in the doctor's room and in the prepared draft. The file contains no patient recording and is excluded from the application image.

### Remaining validation

The automated journeys exercise a small synthetic clinic. Physical cameras, restrictive external networks, certificate trust on personal devices, speech accuracy across speakers, live billing and external message delivery remain separate validation tasks. The application currently returns scoped visit lists for one practice. Add pagination, retention, independent identity controls and operational monitoring before considering a larger rollout.
