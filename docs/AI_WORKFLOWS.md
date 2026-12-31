# Assistance throughout a visit

[Clinic guide](CLINIC.md) · [Try a visit](MVP_WALKTHROUGH.md) · [Evaluation and deployment checks](VERIFICATION.md)

See the [local assistant in the full walkthrough](clinic/watch/README.md). The recording follows the same patient from a search for openings to a signed instruction and a question for the doctor.

Start with a fictional patient who remembers discussing a diary but cannot find the note. Choose **Explore clinic → Patient → Maya Shah → My health → My records → Find related notes**. Search for `keeping a diary`. The clinic ranks passages locally. Open a match and compare the text with the signed record. A reviewer can see which doctor wrote it and which revision supplied it.

[![Local search for a diary, with signed sources](clinic/search.png)](clinic/search.png)

## Using the assistant

**Chat** opens first for patients, doctors and administrators. The newest question and reply appear together at the bottom of the conversation. Source links and booking choices stay with the reply that produced them. The lightbulb opens **Suggestions**. Choose a question or close the list to return to the conversation. An unsent draft stays in the input when you use a suggestion.

Filter suggestions by keyword, then choose a question. **Edit question** loads a local question into the composer for a new turn. **Copy** copies the answer text and any excerpt to the device clipboard. **Check again** reruns the latest question with current context and keeps any unsent draft. For a patient, **Unresolved payments** separates amounts awaiting checkout from transactions under review. Use a source link to open a specific visit or **Payments & receipts** to see the ledger. The assistant cannot submit a payment.

**New chat** starts a separate topic. Pick a recent chat or search by title in the sidebar. On a phone, tap the history clock. Answers are snapshots from the time shown. Ask again to refresh the information or open a linked record. The list shows the 60 most recent chats, each with up to 30 exchanges. Only conversations started after this update are saved.

Individual accounts can reopen chats for seven days after the last message. Shared demo histories are private to the current login and expire after 12 hours of inactivity. Use the trash icon to delete a conversation. **Clear context** forgets the topic but keeps the transcript.

**Gemini** in doctor and administrator demo chats offers three fictional worklist checks when configured. Choose **Summarize the sample shift** and expand **Execution details** to see which steps ran. Only controlled task and role names, queue names and aggregate sample counts go to the planner. Typed questions and record lookups stay local. The reply identifies local fallback if planning fails.

**Briefing** shows the worklist review. Staff can also inspect performance and recent runs. Lab and pharmacy accounts open directly here. Doctors and administrators can switch to **Coordination** and use **Continue in assistant** to return to chat with a selected visit. Switching views keeps the conversation on this page. Reloading a saved chat restores its transcript.

## Where each kind of assistance belongs

| Moment | What runs | What the user does |
| --- | --- | --- |
| Before booking | Local text rules highlight the concern, timing, changes, medication references, history and questions. A missing field becomes a prompt. | The patient chooses what to add, edits the original text and checks the reason carried into booking. |
| Finding a time | **Ask about times** interprets a scheduling request locally and checks the clinic's directory of openings. A selected suggestion is checked again. | Confirm the doctor, time and fee before reserving. The manual date and time filters remain available. |
| Preparing for the visit | A scoped query assembles the patient's reported background, a prior signed note, ongoing schedules, open orders and rechecks that the assigned doctor can see. | The doctor checks the original directions and follows links to previous visits. A missing allergy entry means the history is unknown. |
| In the room | Local Vosk recognizes English microphone segments after consent. An extractive draft combines the reported reason and selected transcript excerpts. | The patient can withdraw consent. Both people control their own microphone capture. The doctor can add excerpts, edit or discard them and must sign to release a note. |
| Reviewing a prescription | Deterministic checks examine the saved draft against recorded facts. Staff can open a separate public product reference. | The doctor checks each finding, verifies the exact product independently and decides what to sign. |
| After the visit | A role-specific assistant answers supported questions from authorized records and opens the matching visit, reminder, pickup or report. | The patient checks the signed source and records their own activity. A reply cannot change a prescription or mark a dose. |
| Checking one plan | **Ask about this visit** uses the selected visit's current signed revision. It can return a verbatim passage with a source link. An amendment retires a previous answer. | Follow **Show in record** to verify the text. For an unsupported question, edit a message to the assigned doctor and decide whether to send it. |
| Starting a shift | A read-only agent checks worklists. A staff member can opt into Gemini planning for fictional examples. | Staff inspect source records, decide which tasks need attention and perform permitted actions through the usual forms. |

The word *assistant* covers several mechanisms here. Intake prompts and consistency checks are local rules. The draft quotes existing text. Speech and semantic search use local models. The optional remote model selects administrative tools and prioritizes results.

## Follow a case across roles

1. As Maya, try `My routine changed yesterday. Can we discuss my activity journal?` under **Find care → Start a visit**. Review the highlighted excerpts, add a detail if necessary, then choose a doctor. Only the reviewed reason should appear in booking.
2. As Dr. Aditi Rao, open the same appointment and read the **Consultation brief**. A previous signed note is a useful starting point. Other clinicians' visits are excluded from this history. A separately [shared document](INTEROPERABILITY.md) has its own permissions and reader.
3. In an active call, the patient chooses **Allow transcription**. A participant chooses **Transcribe my microphone**. Try a short fictional sentence, wait for the text and withdraw consent. Review what was actually captured. The browser sends eight-second segments of 16 kHz mono audio to the clinic, which checks consent and visit state before processing and again before saving text. Previously saved turns remain in the visit.
4. As the doctor, choose **Write note → Prepare draft**. Compare excerpts with their sources. Make edits, add a fictional schedule and use **Review and sign**. There is no automatic release.
5. As the patient, try `What did my doctor prescribe during my last consultation?`, `Which medicines did I mark as taken today?` or `When is my next follow-up?`. Compare the answer to the signed note or log. A question asking for a treatment change should direct the user back to the care team.
6. Request help booking a follow-up. As admin, run **Handoffs**, open the specific request, review an invitation and choose whether to send it. Run the same briefing again to see the matching queue change. The invitation, linked visit or closure reason lives in the follow-up workflow. No model has a send tool.

## Before a prescription is signed

The [review service](../server/src/clinic/review.js) checks missing instructions, past dates, incomplete allergy history, an exact normalized medicine name on the reported allergy list, duplicate or overlapping schedules, and pending verified reports. A schedule match requires the same normalized name, intersecting dates and a common time. Only the signing doctor's authorized history is considered for earlier prescriptions. Check the linked source for any conflict.

An exact string can miss a brand, ingredient, strength, spelling variant or a record from another doctor. The [RxNorm and DailyMed panel](INTEROPERABILITY.md#medicine-knowledge-source) is a separate lookup. No feature here establishes clinical suitability, checks interactions or chooses doses. A blank list of findings is never a safety clearance.

## How staff briefings work

[![A fictional doctor briefing showing inspected queues and model usage](clinic/briefing.png)](clinic/briefing.png)

**Local is the default.** Open **Assistant → Briefing**, select **Overview**, **Handoffs** or **Outstanding work**, and choose **Run briefing**. The local check reads all permitted queues and moves the requested area first. Every card shows a total and up to five links. A link opens the source where a person can take the next step.

| Role | Examples of work the agent can read |
| --- | --- |
| Patient | Upcoming visits, today's scheduled reminders, released results, follow-ups, pickup, messages and payments |
| Doctor | Checked-in patients, drafts, reports, follow-up coordination, unanswered conversations and pickup |
| Admin | Waiting patients, payment questions, delivery problems, unsigned drafts, follow-ups and handoff status |
| Laboratory | New, active, rejected and verified orders awaiting review |
| Pharmacy | Ready, partial and held prescriptions |

**Optional Gemini planning** is available to adult staff using the shared example identities when the operator has enabled the model. Turn on **Use Gemini 3.5 Flash-Lite for fictional samples only**. A new booking made by a visitor belongs in the local check. The remote demonstration is limited to seeded worklists and can inspect a subset of them.

1. The API resolves identity and role, checks the requested mode and focus, and provides a fixed list of allowed read tools. The caller cannot choose a different user's scope.
2. The first [function call](https://ai.google.dev/gemini-api/docs/function-calling), `inspect_queues`, selects up to three distinct queues. The server validates the names, reads the authorized sample records and computes totals.
3. The second call, `prioritize_results`, chooses a queue it has already inspected and can add a further permitted check. Express validates the response and constructs the cards and links from local records. The model cannot invent a count, record link or database filter.
4. On a timeout or malformed response, the app identifies the fallback and checks permitted queues locally in the same sample scope. Use an ordinary local briefing to see newly booked visits. **How this was checked** shows the steps, latency, call count and token usage when available.

The model receives a fixed administrative prompt, role, focus, tool names and aggregate sample counts. The prompt contains no names, dates of birth, visit IDs, clinical text, user questions, messages, recordings, transcripts, contact details, payment details or access codes. Source labels in the screenshot are joined on the server after inspection.

**Recent briefings** shows up to eight runs in the last seven days for the same account and role. Comparison uses the previous run with the same focus and sample scope and only compares common queues. The history stores owner, role, timing, engine, usage, fallback flag, counts and a bounded execution trace. It contains no patient-level links or model prompts. People using the same shared identity also share its briefing history. MongoDB expires old history with a TTL index.

### Inspect and recover a briefing

Open **How this was checked → Execution details** for the current result or expand a run under **Recent briefings**. Each step shows the planner stage or queue, status and elapsed milliseconds. Queue steps show observed counts. Planner steps show token totals when reported. Older runs can lack a trace.

A failed queue gets one fresh read. If that also fails, the briefing lists the missing queue and keeps the other results. An unavailable queue contributes no count. **Retry local checks** or **Retry Gemini on samples** starts a new read with the previous focus and scope. A retry never replays an assignment or invitation.

For a local doctor or administrator briefing, open **Outstanding work** and find an unassigned follow-up. Review the linked visit or choose **Review assignment**. Cancel to leave it untouched. **Approve assignment** uses the signed-in staff member’s existing outreach permissions. The browser reads back the owner even if the write response was lost. If verification fails, **Check ownership again** repeats only the read. Sending an invitation is a separate decision in the visit. The planner cannot assign work.

The [agent tests](../server/test/agent.integration.js) exercise five roles across three focuses, invalid model outputs, outages, partial reads, recovery, source scope and saved usage. The [browser scenario](../client/e2e/briefing.spec.ts) drops a successful assignment response and checks that the browser verifies ownership with a single write. These scenarios use fictional records and controlled failures.

To enable the optional planner on a separate demonstration, supply a single operator-managed API key in `.clinic/ai/gemini`, readable by the clinic service under the private parent directory. Restart the clinic. Leave the file absent for local-only briefings. The configured model is [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite). [Google's API terms](https://ai.google.dev/gemini-api/terms) restrict clinical practice and medical advice, impose age requirements and limit sensitive inputs. Never connect the example planner to clinical care.

## Search, performance and failure behavior

- [Assistant routing](../ai-service/assistant.py) compares English question terms with examples, then limits the chosen topic to the role. The [clinic API](../server/src/clinic/assistant.js) independently checks the topic and fetches only the fields the tool needs. A question about receipts uses payment and refund dates. A reminder question uses the scheduled day in IST and the patient's recorded status.
- [Local retrieval](../ai-service/retrieval.py) combines keyword evidence with a CPU ONNX version of [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). The build checks the pinned tokenizer and model files. Each assistant process loads the encoder once. There is no shared patient vector index. Each search ranks up to 40 summary and instruction passages from 20 authorized signed visits. Returned positions are checked and resolved back to source text. Results are limited to three excerpts.
- The encoder truncates each passage at 256 tokens. Keyword matching can still find a literal term beyond that cutoff. The service falls back to keywords if the encoder fails. When the entire assistant service is down, users can still read, search by literal text and edit records manually.
- Run `docker compose exec -T assistant python evaluate.py` for the [18 fictional search cases](../ai-service/evaluate.py). The recorded build matched the expected top result or abstention on 17 cases, compared with 12 using keywords alone. It missed “walking to the office”. These are development examples. They do not measure clinical accuracy or general performance.

## Why these choices

- [WHO's guidance on large multimodal models](https://www.who.int/news/item/18-01-2024-who-releases-ai-ethics-and-governance-guidance-for-large-multi-modal-models/) and [NHS England's ambient scribing guidance](https://www.england.nhs.uk/long-read/guidance-on-the-use-of-ai-enabled-ambient-scribing-products-in-health-and-care-settings/) informed the reviewable transcript, editable draft, consent controls and visible source text.
- [AHRQ's MATCH toolkit](https://www.ahrq.gov/patient-safety/settings/hospital/match/index.html) and [HL7's order-sign workflow](https://cds-hooks.hl7.org/hooks/order-sign.html) informed the placement of reconciliation checks before signature. HealthSync does not implement a CDS Hooks server.
- The [SAFER guide on test result reporting and follow-up](https://healthit.gov/wp-content/uploads/2025/06/SAFER-Guide-8.-Test-Results-Reporting-Final.pdf) informed the separate laboratory verification, clinician review and patient release steps.
- A [study of generated message drafts in 122 physicians](https://jamanetwork.com/journals/jamanetworkopen/fullarticle/2817615) found increased reading time and no significant change in reply time. That makes actual time to review, overlooked items and corrections useful future evaluation measures. This project has no measured time-saving claim.

For implementation details see the [tool registry](../server/src/clinic/agent.js), [model adapter](../server/src/clinic/gemini.js), [run history](../server/src/clinic/briefing-history.js) and [integration tests](../server/test/agent.integration.js).

## Coordinating care across visits

In the doctor or administrator assistant, ask “Which patients still need attention from yesterday?” or select **Coordination → Check all visits**. Yesterday uses the scheduled visit date in India. The local check groups work by visit. A role such as Reception is a routing suggestion. A named outreach owner comes from the saved assignment.

- Both roles can open follow-ups, outstanding orders and pickup balances. **Review assignment** lets a person take responsibility for an unassigned follow-up. The visit remains the source for invitations, ownership and closure.
- Doctors see their own patients’ unanswered messages and gaps between future signed reminder times and stored entries. A recorded dose is self-reported. Pickup status describes fulfillment, not inventory.
- Administrators see delivery exceptions and unsettled payments. Their response omits clinical content and conversations.

The clinic checks both staff worklists on startup and every minute. **Verify again** reads current sources immediately. Each role’s case keeps the last 20 transitions in MongoDB. A case enters staff review after 24 hours continuously open or when a follow-up date has passed. These are administrative demo thresholds. A cleared case reopens if new work appears. No notifications, bookings, treatments or payments are triggered by the monitor. A single running clinic process serializes checks.

**Investigate case** follows the linked booking and outreach history. If a follow-up is due and the response window has passed, it checks both calendars for the requested day or today if overdue. Openings are suggestions. Staff must confirm availability during booking. The staff assistant can also compare missed linked follow-ups across two seven-day windows ending today in India. The denominator includes completed and missed linked visits only. Email exceptions are evidence of delivery issues and cannot explain a person’s absence on their own.

**Find past notes related to this intake** uses the first 300 characters of the reported reason to search up to 20 earlier signed visits locally. Doctors can search only their own history with that patient. Results reference the latest signed version per visit. If the assistant is unavailable, open the underlying records manually.

Run `node --test test/agent*.integration.js` in the server directory with the clinic test services configured. The policy matrix uses scripted tools and model responses. Evaluate actual local retrieval separately with `python evaluate.py` inside the assistant container. A passing orchestration test says nothing about clinical accuracy.

## My health journey

Open **My health → My records**. The timeline combines signed revisions, consultation events, released reports, dose reports, messages and receipts. Use **Ask my timeline** for five supported questions. Open a row to verify the source. Comparisons use the latest signed revision of each of the two most recent signed visits by appointment date. Differences describe text and schedule fields. They do not establish a change in health.

## Doctor copilot

1. Open a return visit. Inspect previous instructions and compare up to two signed visits with this patient under your own account.
2. Open a shared document. The local reader highlights explicit fields beside the patient-reviewed source text. It can show discrepancies between extracted and submitted metadata. The PDF stays on the patient device. Scans without selectable text need manual entry.
3. In an active visit choose **Prepare draft → Prepare SOAP note**. Review the intake and available consented excerpts. The doctor writes Objective, Assessment and Plan. Append the reviewed text, edit the summary and save. Signing is a separate action.
4. In the signed visit, open **Draft instructions from signed plan**. Check the revision, directions and follow-up, then review the unsent message. Existing drafts are preserved. Recheck the latest signed record before sending, especially after an amendment.

These workflows use local record queries, field matching and extractive drafting. They do not send documents, patient text or clinical decisions to Gemini. Use fictional records for demonstrations.

## Continue an investigation

In Assistant, choose **हिन्दी** and try **आज ली गई दवाएं** as a patient. Switch to English and ask **And yesterday?**. Doctors and administrators can start with **इस हफ्ते कितने फॉलो-अप छूटे?** and compare the previous seven days. Use **Continue in assistant** from a case to check its current owner or booking status.

Each saved chat remembers its own topic, date range, filters or selected case across reloads. Follow-ups query authorized records again. After 30 minutes of inactivity the assistant ignores the previous context. **Clear context** removes it immediately. Shared demo logins have independent contexts. Hindi and Romanized Hindi support covers selected questions and summaries. Signed directions and record excerpts stay in their original language.

Run a briefing and open **How this was checked → Execution details**. Select a step to inspect the recorded tool result and timing. Bars compare each step to the longest step in that run. The graph shows recorded execution order.

## Evaluate retrieval

Run `python evaluate.py` and `python evaluate_workflows.py` inside the assistant container. The second benchmark adds 48 fictional English questions with separate scores for direct matches, paraphrases, missing evidence and unsupported requests. Compare semantic search with the keyword baseline. The agent integration suite checks Hindi and Hinglish routing, login isolation and refreshed evidence separately.

## Resume a worklist review

From **Assistant → Briefing → Worklist review**, select **Start review**. Each click reads at most three local queues using the same role and record permissions as the briefing. Reload or sign in again to the same account and choose **Resume review**. Completed reviews offer **Start new review**. This is a user-paced read-only workflow. It does not run in the background or resume a model conversation.

MongoDB stores one checkpoint per account and role for seven days after the last successful batch. It contains queue identifiers, counts, timestamps and a revision. People sharing a demo account share its checkpoint, unlike the per-login chat topic. Each count is a historical observation. Run a fresh briefing for current source links. If two tabs submit the same revision, only one batch is saved. A failed batch leaves the last saved checkpoint intact.

For a bilingual example, ask “कृपया बताइए मैंने आज कौन सी दवाएं ली हैं?” and follow with “And yesterday?”. Hindi and Hinglish support covers a limited vocabulary for reading worklists, date filters and recorded medication status. “कल” alone needs clarification. The assistant keeps signed wording unchanged.

## Compare performance

Open **Briefing → AI performance & search evaluations**. Bars show elapsed milliseconds for up to eight recent briefings from this account, oldest first. L means local checks and S means a sample planner request, including requests that fell back locally. Different scopes and worklist sizes affect timing. Usage totals include only reported tokens.

The offline chart compares three search configurations on the same 66 fictional questions. Select **Paraphrase** for the 12 reworded questions. The vocabulary helps rank candidate passages without editing the signed record. These examples guided development. They cannot establish accuracy on real patients or unfamiliar wording.

Regenerate the snapshot from the repository root after rebuilding the assistant image.

```sh
docker compose exec -T assistant python benchmark.py > /tmp/healthsync-benchmark.json &&
  cp /tmp/healthsync-benchmark.json client/src/clinic/features/benchmark.json
docker compose exec -T assistant python evaluate_transfer.py
```

The second command runs a separate 12-question set with new wording, distracting passages and unsupported requests. It is excluded from the 66-question comparison.
