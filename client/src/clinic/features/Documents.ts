import { when } from '../api';
import type { Signed, Visit } from '../types';
export async function download(v: Visit, record?: Signed) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  let y = 0;
  function header() {
    doc.setFillColor('#111d33').rect(0, 0, 210, 34, 'F');
    doc.setFillColor('#04b9d6').rect(0, 34, 210, 1.5, 'F');
    doc.setTextColor('#ffffff').setFont('helvetica', 'bold').setFontSize(19).text('HealthSync', 18, 16);
    doc
      .setFontSize(10)
      .text('DIGITAL CLINIC    /    SYNTHETIC SANDBOX    /    NOT FOR CLINICAL USE', 18, 25);
    y = 50;
  }
  function line(value: string, bold = false) {
    doc
      .setTextColor('#172e4d')
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setFontSize(bold ? 13 : 11);
    for (const part of doc.splitTextToSize(value, 170)) {
      if (y > 275) {
        doc.addPage();
        header();
        doc
          .setTextColor('#172e4d')
          .setFont('helvetica', bold ? 'bold' : 'normal')
          .setFontSize(bold ? 13 : 11);
      }
      doc.text(part, 18, y);
      y += 6;
    }
    y += 3;
  }
  header();
  line(record ? 'Visit summary and prescription' : 'Payment receipt', true);
  line('Patient: ' + v.patient.name);
  line('Clinician: Dr. ' + v.doctor.name + ' / ' + v.specialty);
  line('Visit: ' + when(v.date) + ' at ' + v.time + ' IST');
  line('Visit reference: ' + v.id);
  if (record) {
    line('Summary', true);
    line(record.summary);
    line('Instructions', true);
    line(record.instructions);
    for (const m of record.medicines) {
      line(m.name, true);
      line(m.instructions);
      line('From ' + m.start + ' for ' + m.days + ' days at ' + m.times.join(', ') + ' IST');
    }
    if (record.followUp) line('Follow-up: ' + record.followUp);
    line(
      'Signed by Dr. ' +
        record.signedBy +
        ' on ' +
        when(record.signedAt) +
        ' / revision ' +
        record.revision,
    );
    if (v.records?.at(-1)?.revision !== record.revision)
      line('SUPERSEDED. See the latest signed record.', true);
  } else if (v.receipt) {
    const r = v.receipt;
    line('Receipt: ' + r.number);
    line('Transaction: ' + r.transaction);
    line('Paid on ' + when(r.paidAt) + ' for booking on ' + r.serviceDate);
    line('Consultation fee: INR ' + (r.amount / 100).toFixed(2), true);
    if (r.refundedAt) line('Refunded in full on ' + when(r.refundedAt), true);
    line('Sandbox transaction. No real funds transferred.');
  }
  doc.save((record ? 'visit-' + record.revision : 'receipt') + '-' + v.id + '.pdf');
}
