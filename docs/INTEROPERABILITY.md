# Signed documents, sharing and medicine references

[Walk through a visit](MVP_WALKTHROUGH.md) · [Clinical records](clinic/records.png) · [Verification](VERIFICATION.md)

A patient can take a structured copy of one signed document or let another doctor in the clinic read that version. Doctors and pharmacy staff can also look up the identity and published labels of selected example products. Both workflows use fictional cases.

## Try the patient flow

1. In **Explore clinic**, choose **Patient → Maya Shah → My health → My records**. Search for `journal`, filter to prescriptions and open **Export or share** on the recent signed review.
2. Pick **Visit summary**, **Prescription** or the reviewed **Practice panel**. **Download FHIR JSON** produces a document with patient and doctor names. Use synthetic input only. No upload to an external health system occurs.
3. For an in-clinic share, pick **one** listed doctor and **1 hour** or **24 hours**. Read and confirm the consent statement. Use **Share document**. Downloading a file does not create a grant.
4. Sign into the selected doctor workspace in a separate tab. Under **Patients → Clinical records → Shared with me**, select **Open shared document**. The recipient sees the selected document. This grant gives no access to the originating chat, billing history, other records or source visit.
5. Back in the patient's tab, check the open count and last-opened time, then **Revoke access**. The next server read is denied. The recipient's open view rechecks periodically. A downloaded file, screen capture or information already read cannot be recalled.

[![Patient choosing one version to download or share](clinic/exchange.png)](clinic/exchange.png)

## What the JSON contains

HealthSync targets [HL7 FHIR R4 documents](https://hl7.org/fhir/R4/documents.html) and the [ABDM implementation guide, release 6.5.0](https://www.nrces.in/ndhm/fhir/r4/). A `Bundle` of type `document` starts with a `Composition`. Entries have opaque UUID references that resolve inside that document. Each example below was generated from a disposable test clinic.

| Example download | Source | Contents |
| --- | --- | --- |
| [OPConsultRecord](clinic/examples/OPConsultRecord.json) | Latest released note on a completed visit | Outpatient encounter and document reference with the summary, patient instructions and any requested follow-up date |
| [PrescriptionRecord](clinic/examples/PrescriptionRecord.json) | Latest signed prescription with at least one item | Medication requests with the name and directions as signed, date bounds and scheduled times in IST |
| [DiagnosticReportRecord](clinic/examples/DiagnosticReportRecord.json) | Latest verified report released by the doctor on a completed visit | Laboratory report, observation text and the doctor's review |

The exporter preserves signed text without inferring diagnoses, drug identifiers or test codes. A local identifier is not an ABHA number, a registry identifier or a guarantee of anonymity. Each prescription document describes the order when signed. The reminder log, pickup status and current use of the medicine are separate concerns. A clinic signature here records a release by the signed-in doctor. These files carry no qualified digital signature.

### Visibility and revision rules

- The patient and the assigned doctor can export a current published version. An unsigned draft by itself produces no document. The previous signed release stays current until a replacement is signed.
- A patient can share with a different enabled, verified doctor who has a confirmed, ongoing or completed visit with the patient. The server rechecks the relationship, recipient, term, revocation and version when opening. The patient sees the access history even after revocation.
- Signing a new note retires grants to the prior note or prescription. A pending report correction removes the old report from current exchange even though its earlier release remains in the patient's history. A new release needs a new grant.
- These are deliberate product boundaries. The [exchange service](../server/src/clinic/exchange.js) controls access, the [FHIR exporter](../server/src/clinic/fhir.js) builds the document and the [reader](../client/src/clinic/features/Exchange.tsx) shows plain text from the narrative.

### Repeat profile validation

Use the [test setup](CLINIC_STRUCTURE.md#repeatable-verification), a Java runtime and the [HL7 validator CLI](https://github.com/hapifhir/org.hl7.fhir.core/releases). The recorded run used Java 21 and validator 7.0.11. Cache the official packages and dependencies before running offline. The script uses FHIR 4.0.1 and `ndhm.in#6.5.0`.

~~~sh
FHIR_VALIDATOR=/absolute/path/to/validator_cli.jar ./scripts/check-fhir.sh
~~~

This creates a temporary clinic, tests export and consent, writes all three JSON documents into a temporary directory and checks each validation outcome. The script requires three outcomes with no errors or warnings. It uses `-tx n/a`. Terminology server checks are disabled, so a successful run does not validate all codes or clinical content. For example, the validator reported that the attachment MIME type could not be checked offline.

### Where ABDM integration stops

The current functionality covers document generation under the Indian profiles and a local consent exercise. The [National Health Authority's HIP and HIU guidance](https://abdm.gov.in/strapicms/uploads/HIP_HIU_Guidelines_f85df336ec.pdf#page=8) describes exchange through the ABDM consent manager and gateway. A clinic-local grant cannot authorize that exchange.

There is no ABHA verification, facility or professional registry integration, care-context linking, network consent artifact, encrypted health information transfer or gateway callback here. A future integration would first need an authorized sandbox environment, synthetic identities, explicit data mapping, consent and transfer lifecycle tests, terminology checks and independent review. HealthSync has no ABDM certification.

## Medicine knowledge source

In the doctor prescription editor or **Pharmacy → Prescription queue**, choose **Medicine reference**. Search for `paracetamol` to find an example entry. Select the exact form and strength, then choose **Check sources**. The reference panel is independent of the prescription editor. Opening or closing it leaves the draft unchanged.

[![Product identity with links to published label versions](clinic/reference.png)](clinic/reference.png)

1. Search runs in the browser over nine example US products. Only a selected public RxCUI, an RxNorm concept identifier, can be submitted for lookup.
2. The server requests [RxNorm concept properties](https://lhncbc.nlm.nih.gov/RxNav/APIs/api-RxNorm.getRxConceptProperties.html). It requires the chosen ID, canonical name, clinical drug term type and unsuppressed status. A mismatch or outage yields an unavailable message.
3. The server queries the [DailyMed label service](https://dailymed.nlm.nih.gov/dailymed/webservices-help/v2/spls_api.cfm) for the same RxCUI. Up to three returned examples show a title, publication date, version and source link. If only DailyMed fails, the confirmed identity stays visible. An empty result and an unavailable source have different messages.
4. The adapter reuses a successful lookup for 12 hours per process and briefly holds failed requests to avoid rapid retries. It sends no patient identity, visit, search string or prescription text to either provider.

This is a small US reference catalog. It cannot establish Indian product equivalence, availability, suitability, dose, allergy safety or drug interactions. The [separate pre-sign checks](AI_WORKFLOWS.md#before-a-prescription-is-signed) look only at the user's recorded information. No absence of warnings constitutes approval.

The product data comes from the U.S. National Library of Medicine, National Institutes of Health, Department of Health and Human Services. NLM has no responsibility for HealthSync and endorses no product. See the [RxNav terms](https://lhncbc.nlm.nih.gov/RxNav/TermsofService.html), [server adapter](../server/src/clinic/references.js) and [source checks](../server/test/references.integration.js).
