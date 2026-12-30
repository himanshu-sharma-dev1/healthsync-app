# One visit, five workspaces

For the latest interface, see the [narrated walkthroughs](watch/README.md) or [open the searchable video player](https://iktaratech.com:9019/watch/). The shorter silent video and gallery below cover the earlier clinic build.

[Watch the two-minute video](https://raw.githubusercontent.com/himanshu-sharma-dev1/healthsync-app/main/docs/clinic/HealthSync-five-workspaces.mp4) · [Captions](HealthSync-five-workspaces.srt) · [Read the 18-page guide](guide.pdf) · [Run the visit yourself](../MVP_WALKTHROUGH.md)

Maya Shah wants to discuss an activity journal. She books Dr. Aditi Rao. A delayed payment gives reception a chance to check the original transaction. Later, a lab result, a prescription and a return visit bring the same people back together.

The [video file](HealthSync-five-workspaces.mp4) is a silent, annotated tour made from 27 browser captures of a connected visit with fictional information. The additional gallery below also includes separate examples of search, medicine sources and the optional staff planner. Counts, dates and appointment states can differ between the examples.

[![Maya's care timeline](patient.png)](patient.png)

## Follow the video

| Time | Person | What to look for |
| --- | --- | --- |
| 00:00 | Maya | Review the [highlighted reason](intake.png), [choose a doctor](doctors.png) and reserve a time. |
| 00:17 | Maya and reception | The [Stripe simulation](payment.png) leaves a payment under review. Reception checks the existing transaction. |
| 00:34 | Maya and Dr. Rao | Check in, start the visit, [join the room and use chat](call.png). The patient controls transcription consent. |
| 00:47 | Dr. Rao | Compare [suggested excerpts](draft.png) with source text. [Review the saved draft](sign.png) before signing. |
| 00:57 | Dr. Rao and Kavya | Order a test. The [laboratory](lab.png) verifies it. The doctor [reviews and releases this version](release.png). |
| 01:20 | Neel | Record one practice unit and confirm that the [remaining balance](handoff.png) survives a reload. |
| 01:32 | Maya | [Download one FHIR document](exchange.png), open the signed record and review the linked reminders. |
| 01:47 | Maya | Schedule a recheck, try the Razorpay simulation and [open the linked appointment](follow.png). |

## Check the work behind each screen

| Person | Starting point | Detail |
| --- | --- | --- |
| Patient | [My records](records.png) | [Find a diary entry](search.png) from the words “keeping a diary”. The original note uses the word “journal”. |
| Doctor | [Today](doctor.png) | [Search assigned patients](patients.png) or run [a staff briefing](briefing.png) to see tasks and links. |
| Administrator | [Overview](admin.png) | Compare arrivals, collections and unresolved work without opening consultation text. |
| Laboratory | [Worklist](lab.png) | Distinguish an order awaiting collection from a verified result awaiting doctor review. |
| Pharmacy | [Prescription queue](pharmacy.png) | Try the separate [medicine reference](reference.png) without modifying a prescription. |

[![Doctor's sample briefing with observed model calls, sources and counts](briefing.png)](briefing.png)

## On a phone

| Next visit | Visit conversations | Self-reported medicine log |
| --- | --- | --- |
| [![Home on a phone](patient-phone.png)](patient-phone.png) | [![Message inbox on a phone](messages-phone.png)](messages-phone.png) | [![Medicine log on a phone](medicines-phone.png)](medicines-phone.png) |

## Inspect the exported files

Download a synthetic [visit summary](examples/OPConsultRecord.json), [prescription](examples/PrescriptionRecord.json) or [reviewed report](examples/DiagnosticReportRecord.json). The [interoperability guide](../INTEROPERABILITY.md) explains content, validation, limits and the local sharing exercise.

[AI and human review](../AI_WORKFLOWS.md) · [Payment simulations](../PAYMENTS.md) · [Verification record](../VERIFICATION.md) · [Earlier three-workspace tour](../showcase/README.md)
