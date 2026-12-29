import { v5 as uuid } from 'uuid';
import { nextDate } from './common.js';

const profile = 'https://nrces.in/ndhm/fhir/r4/StructureDefinition/';
const local = 'https://healthsync.example.test/id/';
const opaque = (key) => uuid(local + key, uuid.URL);
const coding = (code, display, system = 'http://snomed.info/sct') => ({
  coding: [{ system, code, display }],
});
const kinds = {
  OPConsultRecord: coding('371530004', 'Clinical consultation report'),
  PrescriptionRecord: coding('440545006', 'Prescription record'),
  DiagnosticReportRecord: coding('721981007', 'Diagnostic studies report'),
};

// Pin grants to a published version. An amendment awaiting review invalidates
// the old report for exchange even though patients can still see its history.
export function documents(v) {
  const note = v.records.at(-1);
  if (v.status !== 'completed' || !note?.signedAt) return [];
  const version = note.revision;
  const docs = [
    {
      key: 'visit-' + version,
      version,
      kind: 'OPConsultRecord',
      title: 'Visit summary',
      date: note.signedAt,
    },
  ];
  if (note.medicines.length)
    docs.push({
      key: 'rx-' + version,
      version,
      kind: 'PrescriptionRecord',
      title: 'Prescription',
      date: note.signedAt,
    });
  for (const o of v.orders) {
    const report = o.reports.at(-1);
    if (o.status === 'reviewed' && report?.review)
      docs.push({
        key: 'lab-' + o.id + '-' + report.version,
        version: report.version,
        kind: 'DiagnosticReportRecord',
        title: o.test,
        date: report.review.at,
      });
  }
  return docs;
}

const xml = (value) =>
  value
    .toWellFormed()
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
function narrative(lines) {
  return {
    status: 'generated',
    div:
      '<div xmlns="http://www.w3.org/1999/xhtml">' +
      lines.map((value) => '<p>' + xml(value) + '</p>').join('') +
      '</div>',
  };
}

function identity(actor, patient) {
  return {
    identifier: [
      {
        type: coding(
          ...(patient ? ['MR', 'Medical record number'] : ['PRN', 'Provider number']),
          'http://terminology.hl7.org/CodeSystem/v2-0203',
        ),
        system: local + actor.role,
        value: opaque(actor.role + '/' + actor.id),
      },
    ],
    name: [{ text: actor.name }],
  };
}

// The signed text is authoritative. Do not infer diagnoses, products or test
// codes from free text, or expose local database IDs as health identifiers.
export function bundle(v, doc) {
  const note = v.records.at(-1);
  const date = doc.date.toISOString();
  const id = opaque('documents/' + v.id + '/' + doc.key);
  const entry = [];
  function add(resourceType, lines, fields, name = resourceType) {
    const resourceId = opaque(id + '/' + resourceType + '/' + entry.length);
    const fullUrl = 'urn:uuid:' + resourceId;
    entry.push({
      fullUrl,
      resource: {
        resourceType,
        id: resourceId,
        meta: { profile: [profile + name] },
        text: narrative(lines),
        ...fields,
      },
    });
    return { reference: fullUrl, type: resourceType };
  }
  const subject = add('Patient', [v.patient.name], identity(v.patient, true));
  const author = add('Practitioner', [v.doctor.name], identity(v.doctor, false));
  const type = kinds[doc.kind];
  const section = [];
  const compose = (title, lines, refs) =>
    section.push({ title, code: type, text: narrative(lines), entry: refs });
  let encounter;
  if (doc.kind === 'OPConsultRecord') {
    encounter = add('Encounter', ['Outpatient visit on ' + v.date], {
      status: 'finished',
      class: {
        system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
        code: 'AMB',
        display: 'ambulatory',
      },
      subject,
      participant: [{ individual: author }],
    });
    const lines = [
      note.summary,
      note.instructions,
      ...(note.followUp ? ['Follow-up requested for ' + note.followUp] : []),
    ].filter(Boolean);
    const data = Buffer.from(lines.join('\n\n')).toString('base64');
    const record = add('DocumentReference', lines, {
      status: 'current',
      docStatus: 'final',
      subject,
      date,
      author: [author],
      content: [{ attachment: { contentType: 'text/plain', data, title: doc.title } }],
    });
    compose(doc.title, lines, [record]);
  } else if (doc.kind === 'PrescriptionRecord') {
    const lines = [];
    const requests = note.medicines.map((m) => {
      const end = nextDate(m.start, m.days - 1);
      const label =
        m.name +
        ' — ' +
        m.instructions +
        ' (' +
        m.start +
        ' to ' +
        end +
        ', ' +
        m.times.join(', ') +
        ' IST)';
      lines.push(label);
      return add('MedicationRequest', [label], {
        status: 'active',
        intent: 'order',
        medicationCodeableConcept: { text: m.name },
        subject,
        authoredOn: date,
        requester: author,
        dosageInstruction: [
          {
            text: m.instructions,
            timing: {
              repeat: {
                boundsPeriod: { start: m.start, end },
                timeOfDay: m.times.map((t) => t + ':00'),
              },
            },
          },
        ],
      });
    });
    compose(doc.title, lines, requests);
  } else {
    const order = v.orders.find((o) => 'lab-' + o.id + '-' + o.reports.at(-1)?.version === doc.key);
    const r = order.reports.at(-1);
    const code = { text: order.test };
    const collection = order.history.findLast((step) => step.status === 'collected');
    const result = add('Observation', [order.test, r.text], {
      status: 'final',
      code,
      subject,
      valueString: r.text,
      issued: r.at.toISOString(),
      effectiveDateTime: collection?.at.toISOString(),
      performer: [{ display: r.by }],
    });
    const lines = [order.test, r.text, r.review.comment];
    const report = add(
      'DiagnosticReport',
      lines,
      {
        status: 'final',
        code,
        subject,
        issued: date,
        resultsInterpreter: [author],
        result: [result],
        conclusion: r.review.comment,
      },
      'DiagnosticReportLab',
    );
    compose(doc.title, lines, [report]);
  }
  add(
    'Composition',
    [
      doc.title,
      v.patient.name,
      'Reviewed by ' + v.doctor.name + ' on ' + date,
      'Fictional HealthSync record',
    ],
    {
      status: 'final',
      type,
      subject,
      encounter,
      date,
      author: [author],
      title: doc.title,
      section,
    },
    doc.kind,
  );
  entry.unshift(entry.pop());
  return {
    resourceType: 'Bundle',
    id,
    meta: { versionId: String(doc.version), profile: [profile + 'DocumentBundle'] },
    identifier: { system: local + 'document', value: id },
    type: 'document',
    timestamp: date,
    entry,
  };
}
