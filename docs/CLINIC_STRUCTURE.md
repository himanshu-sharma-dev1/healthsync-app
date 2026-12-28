# Clinic structure and verification

Read [the clinic guide](CLINIC.md) for access and [the walkthrough](MVP_WALKTHROUGH.md) to try the three roles. This document maps the running code. The older [engineering plan](ENGINEERING_PLAN.md) covers the longer roadmap.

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
  UI -->|HTTP and Socket.IO| API[Express clinic]
  API -->|Role-scoped reads and commands| DB[(MongoDB)]
  API -->|Question or consented input| AI[Local Python assistant]
  API -->|Queued sandbox mail| Mail[Mailpit]
  Patient <-->|WebRTC media| Doctor
~~~

The production build serves one React application from Express. The domain profile places nginx in front of it. The API owns permissions, workflow state and appointment data. React Query refreshes the current user's visit list and inbox. The room uses Socket.IO for signaling. Video and audio travel through WebRTC. The optional transcript takes a separate path to the assistant.

### Source map

| Path | Responsibility |
| --- | --- |
| `client/index.html` and `client/src/clinic/main.tsx` | Active entry, session, route selection, responsive header, sign-out and application state |
| `client/src/clinic/FrontDesk.tsx`, `Welcome.tsx`, `Preferences.tsx` and `ui.tsx` | Original illustrations, landing page, directory, login, theme, navigation language and shared components |
| `client/src/clinic/portals/` | Home and arrival queue, reception, practice reports, accounts, profile and delivery controls |
| `client/src/clinic/features/Booking.tsx`, `Checkout.tsx`, `Billing.tsx` and `Visit.tsx` | Reservations, sandbox settlement, refunds, appointment progress and doctor editor |
| `client/src/clinic/features/VisitPreparation.tsx`, `VisitDocument.tsx` and `intakeDocument.ts` | Intake changes, calendar export, browser-only PDF and text extraction, review and sharing |
| `client/src/clinic/features/Call.tsx`, `MediaRoom.ts` and `Messages.tsx` | Device preview, media lifecycle, transcript controls, visit messages and inbox |
| `client/src/clinic/features/History.tsx`, `Documents.ts`, `Medicines.tsx` and `FollowUps.tsx` | Searchable history, revision-aware PDF exports, dose reporting and recheck coordination |
| `client/src/clinic/features/SandboxGuide.tsx` | Role-specific demo steps and separate sign-in links |
| `server/src/index.js` and `server/src/clinic/app.js` | Process startup, MongoDB, Express and WebSocket lifecycle, static front end and five-second worker |
| `server/src/clinic/identity.js`, `administration.js` and `server/src/models/User.js` | Accounts, demo identities, profile, sessions, access changes and practice details |
| `server/src/clinic/samples.js` | Initial fictional history, practice reminder schedule and matched sandbox payments for the shared patient |
| `server/src/clinic/visits.js` and `care-schema.js` | Visit document, active-slot constraints, projection for each role, event history and follow-up links |
| `server/src/clinic/scheduling.js` and `billing.js` | Availability, booking, holds, arrival, missed visits, payment attempts, receipts, refunds and cancellations |
| `server/src/clinic/rooms.js`, `records.js` and `assistant.js` | Room admission, participant messaging, draft revision checks, releases, dose reports and constrained assistant tools |
| `server/src/clinic/follow-ups.js` and `reports.js` | Derivation of open work, linked appointments, outreach transitions and scoped daily totals |
| `server/src/clinic/notifications.js`, `reminders.js`, `mail.js` and `deliveries.js` | In-app alerts, read markers, language and quiet hours, delivery outbox, SMTP and operator retries |
| `ai-service/` | FastAPI endpoints for question matching, exact passages from signed records, draft excerpts and local speech recognition |
| `compose.yaml`, `compose.domain.yaml` and `infrastructure/domain.conf` | Local services, optional HTTPS gateway and persistent storage |

The original React pages and the previous server entry at `server/src/prototype.js` remain available for comparison. The clinic entry does not mount the prototype's payment, demo-success or consultation routes. Use a dedicated clinic database. There is no automatic import of prototype data.

## Data ownership and failure behavior

The server loads examples only when both `CLINIC_SANDBOX` and `CLINIC_SAMPLE_VISITS` are true. Compose enables both by default. After account and index setup, the loader skips any practice with existing visits. For an empty practice it selects verified, enabled demo identities by address and role. Example visits use the ordinary MongoDB collection, availability checks for the future booking, dose planner, receipt formatter and role projections. A cancellation therefore releases an actual sandbox slot and matches a sandbox charge. The browser receives a `sample` flag for labelling these visits. There is no client-side fallback history.

- **Identity** • A sandbox role opens a seeded example account. Newly registered users are patients. An administrator creates and approves doctors. Server sessions expire after 12 hours. The browser holds the session in tab storage. Theme and navigation language persist in local storage. A doctor can move between the visit and room while editing. Save the draft to persist it across a refresh.
- **Booking** • An active reservation constrains both doctor and patient at a start time through two unique indexes. Each patient booking request carries a unique reference. Repeating the reference with different data fails. The server uses the approved doctor's schedule and snapshots the specialty and price. Fees on visits are in paise. Dates and slots are interpreted in Asia/Kolkata. A user can book up to 90 days out.
- **Checkout** • The server records a pending review before dispatching the local attempt. The separate `SandboxCharge` record must match the attempt, appointment, amount and currency before confirmation. A delayed response leaves the slot in review. Reconciliation reads that attempt again. A missing ledger match remains unresolved and requires operator investigation. The ordinary 15-minute expiry only releases unpaid holds in pending or failed states. A paid cancellation checks the original charge and records the sandbox refund on the visit.
- **Consultation** • Check-in adds an arrival timestamp. Starting the consultation is an explicit doctor action. One patient and one assigned clinician may join an eligible room. Leaving or losing a connection does not sign or finish a visit. The app keeps room presence in one process. A browser reconnect must establish media again.
- **Notes and reminders** • Draft changes use a revision check. Signing releases a new version, closes the room and computes the schedule. Amendments preserve previous signatures and self-reports. At most 1,200 upcoming dose times can be created per signing. Scheduled doses can be reported only once due. Taking or skipping a dose records the patient's own report. A linked recheck is reserved separately. Cancelling it makes the original follow-up available to book again.
- **Corrections** • `NotePreview.tsx` displays changes and lets clinicians compare their local copy with the latest server version. The server checks the revision on save and signature. If the prescription is unchanged, pending entries retain their identifiers, times and reminder state. Previously reported entries retain their signed revision. An unchanged prior recheck date is valid on a correction. A new recheck must be today or later.
- **Communication** • The delivery outbox lives with the visit. Before sending, the worker rechecks the current appointment, dose or follow-up and the patient's preference. A stale queued reminder can be cancelled. A definite connection refusal has bounded retries. Ambiguous or stalled delivery goes to review. An administrator can request a retry. SMTP acceptance, reading an in-app alert and reporting a dose are separate events.
- **Role boundaries** • Each request resolves the current user. Patient views include their signed records. The assigned doctor may also see a working draft, the permitted patient background and transcript. Admins receive a limited operational view including identity, dates, price, payment state, receipt and event history. The admin API excludes the clinical record, conversation and transcription contents.
- **Reception and intake** • Reception uses an admin account and the ordinary reservation flow. Patients add the reason and optionally share one reviewed document before the consultation starts. Only the reviewed text and fields are persisted. Removal checks the filing timestamp. That attachment stays out of assistant inputs, receipts and calendar events.
- **Follow-up queue** • A signed recheck or a missed visit can have a booking request, staff owner, invitation or closure reason. The linked appointment takes precedence while active. A cancelled, missed or expired linked reservation returns the original item to the queue. Staff coordinate using scheduling data only.
- **Export and reporting** • The client fetches the visit again before exporting its receipt, summary or prescription. A replaced revision is available only as a marked historical summary. Reports group appointments by service date, receipts and refunds by transaction date, and open follow-ups by the requested date. Waiting time uses arrivals with a recorded start. The missed-visit rate divides missed visits by completed plus missed visits. Empty denominators stay unavailable.

## Selected HTTP operations

All paths are relative to `/api`. Most writes require an authenticated session. The UI is the reference client. See `server/src/clinic/common.js` for validation and error handling.

| Area | Operations |
| --- | --- |
| Service and identity | `GET /health`, `GET /config`, `GET /directory`, `POST /auth/demo`, `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/profile`, `PUT /auth/password`, `POST /auth/logout` |
| Availability and booking | `GET /doctors`, `GET /doctors/:id/availability?date=YYYY-MM-DD`, `GET /appointments`, `POST /appointments`, `GET /appointments/:id` |
| Visit changes | Under `/appointments/:id` use PATCH for `/reschedule` or `/cancel` and POST for `/pay`, `/reconcile`, `/check-in`, `/missed` or `/start` |
| Patient preparation and outreach | Under `/appointments/:id` use PATCH for `/intake`, POST or DELETE for `/preparation` and POST for `/outreach` |
| Encounter and communication | Under `/appointments/:id` use GET for `/background` and POST for `/history-search`, `/draft`, `/sign`, `/dose`, `/dose-correction`, `/messages`, `/consent`, `/speech` or `/prepare` |
| Rooms and lookup | `POST /video/create-room`, `GET /video/room/:id`, `GET /video/presence`, `GET /ai/status`, `POST /ai/chat` |
| Practice | `GET /admin`, `POST /admin/patients`, `POST /admin/doctors`, `PATCH /admin/users/:id`, `PUT /admin/doctors/:id`, `PUT /doctors/:id/hours`, `GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD` with optional `doctorId` |
| Delivery | `GET /notifications`, `POST /notifications/read`, `GET /admin/deliveries`, `POST /admin/deliveries/:id/retry` |

## Assistant boundary

The Python service chooses a supported topic by comparing English terms with example questions. Node checks the topic against the user's permitted tools and queries scoped visit data. Answers include links to matching visits. Draft preparation extracts text from intake and transcript for review. There is no general-purpose language model or external inference account.

For a return visit, history search ranks passages from up to 20 prior signed visits shared by that patient and doctor. The API checks each returned passage against its source before displaying it. A private draft and another doctor's notes are outside this search. Message questions use sender and time to find threads awaiting a response. The text of the conversation is excluded from the assistant. Manual record lookup and editing stay available if the Python service is down.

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
- `server/test/persistence.js` starts a disposable MongoDB container on its own internal network. It exercises code-gated entry, restarts the app and database during an uncertain payment, reconciles it after restart and tests manual care with the assistant unavailable. It leaves the running Compose database alone.
- `check-call.sh` needs a built client. It starts a disposable coturn container without publishing ports, requires relay candidates in both browsers and verifies selected connection statistics and received video. The ordinary browser test uses direct local candidates. Both use simulated Chromium devices. Run these checks sequentially so they do not share Playwright output files.

Use `TEST_MONGO`, `TEST_ASSISTANT` and `TEST_SMTP` to point tests at a dedicated test stack when needed. On platforms without access to Docker bridge addresses use a Linux test host. Never point the scripts at production infrastructure.

The Chromium microphone fixture at `client/e2e/fixtures/appointment.wav` is synthetic English speech generated for this test with eSpeak. It says “My next appointment is tomorrow morning.” The test checks that the consenting patient's speech produces recognizable words in the doctor's room and in the prepared draft. The file contains no patient recording and is excluded from the application image.

### Remaining validation

The automated journeys exercise a small synthetic clinic. Physical cameras, restrictive external networks, certificate trust on personal devices, speech accuracy across speakers, live billing and external message delivery remain separate validation tasks. The application currently returns scoped visit lists for one practice. Add pagination, retention, independent identity controls and operational monitoring before considering a larger rollout.
