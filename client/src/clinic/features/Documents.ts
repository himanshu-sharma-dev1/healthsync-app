import { api, appointment, time, when } from '../api';
import type { Signed, Visit } from '../types';

// Built-in PDF fonts cannot shape Indic text. Let the browser draw affected
// paragraphs with its installed fonts. Keep ordinary PDF text selectable.
function shapedLines(value: string, bold: boolean, draw: (line: HTMLCanvasElement) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 1740;
  canvas.height = 62;
  const ctx = canvas.getContext('2d')!;
  ctx.font = (bold ? 'bold ' : '') + ' 37px system-ui,sans-serif';
  ctx.fillStyle = '#172e4d';
  const add = (line: string) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillText(line, 2, 44);
    draw(canvas);
  };
  const pieces = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  let line = '';
  for (const word of value.split(/(\s+)/)) {
    if (ctx.measureText(line + word).width > 1735 && line) {
      add(line);
      line = '';
    }
    if (ctx.measureText(word).width > 1735) {
      for (const { segment } of pieces.segment(word)) {
        if (ctx.measureText(line + segment).width > 1735) {
          add(line);
          line = '';
        }
        line += segment;
      }
    } else line += word;
  }
  if (line) add(line);
}

const inr = (amount: number) => 'INR ' + (amount / 100).toFixed(2);
const dated = (iso: string) => when(iso) + ' at ' + time(iso) + ' IST';

export async function download(selected: Visit, requested?: Signed, prescriptionOnly = false) {
  // A new signed revision or refund may arrive between dashboard refreshes.
  const v = await api<Visit>(appointment(selected.id));
  const record = requested && v.records?.find((r) => r.revision === requested.revision);
  if (requested && !record) throw new Error('This version is unavailable. Open the signed visit again.');
  const older = record && v.records?.at(-1)?.revision !== record.revision;
  if (prescriptionOnly && (older || !record?.medicines.length))
    throw new Error('Open the latest signed prescription to download it.');
  if (!record && !v.receipt) throw new Error('No verified receipt is available.');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  const title = prescriptionOnly
    ? 'Prescription'
    : record
      ? 'Visit summary and prescription'
      : 'Payment receipt';
  const badge = older
    ? 'SUPERSEDED'
    : record
      ? 'SIGNED   /   R' + record.revision
      : v.receipt?.refundedAt
        ? 'REFUNDED'
        : 'PAID';
  doc.setProperties({ title, author: 'HealthSync personal project' });
  let y = 0;
  function pageHeader() {
    doc.setFillColor('#111d33').rect(0, 0, 210, 30, 'F');
    doc.setFillColor('#16c5e8').roundedRect(18, 13, 10, 4, 1, 1, 'F').roundedRect(21, 10, 4, 10, 1, 1, 'F');
    doc.setTextColor('#ffffff').setFont('helvetica', 'bold').setFontSize(16).text('HealthSync', 32, 17);
    doc
      .setFontSize(10)
      .setTextColor(older ? '#ffacaa' : '#83edf0')
      .text(badge, 192, 16, { align: 'right' });
    doc.setFillColor('#12b6de').rect(0, 30, 210, 1, 'F');
    doc.setFontSize(19).setTextColor('#14294a').text(title, 18, 45);
    doc
      .setFont('helvetica', 'normal')
      .setFontSize(9)
      .setTextColor('#50627b')
      .text('Visit reference: ' + v.id, 18, 52)
      .text(when(v.date) + '   /   ' + v.time + ' IST', 192, 52, { align: 'right' });
    y = 64;
  }
  function space(height: number) {
    if (y + height > 274) {
      doc.addPage();
      pageHeader();
    }
  }
  function line(value: string, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(11);
    for (const paragraph of value.replace(/\r\n?/g, '\n').split('\n')) {
      if (/[^\u0020-\u00ff]/u.test(paragraph)) {
        shapedLines(paragraph, bold, (canvas) => {
          space(7);
          doc.addImage(canvas, 'PNG', 18, y - 4.5, 174, 6.2, undefined, 'FAST');
          y += 7;
        });
        continue;
      }
      for (const part of doc.splitTextToSize(paragraph, 174)) {
        space(6);
        doc
          .setTextColor('#172e4d')
          .setFont('helvetica', bold ? 'bold' : 'normal')
          .setFontSize(11)
          .text(part, 18, y);
        y += 6;
      }
    }
    y += 2;
  }
  function section(label: string) {
    space(22);
    doc.setDrawColor('#cfdeeb').line(18, y, 192, y);
    doc
      .setTextColor('#10668a')
      .setFont('helvetica', 'bold')
      .setFontSize(10)
      .text(label.toUpperCase(), 18, y + 8);
    y += 16;
  }
  pageHeader();
  line('Patient: ' + v.patient.name, true);
  line('Clinician: Dr. ' + v.doctor.name + ' / ' + v.specialty);
  if (record) {
    if (older)
      line('This revision has been replaced. Open the latest signed visit for current information.', true);
    if (!prescriptionOnly) {
      section('Visit summary');
      line(record.summary);
      section('Instructions');
      line(record.instructions);
    }
    if (record.medicines.length) section('Prescription');
    for (const [index, m] of record.medicines.entries()) {
      space(24);
      line(index + 1 + '. ' + m.name, true);
      line(m.instructions);
      line(
        'From ' +
          when(m.start) +
          ' for ' +
          m.days +
          (m.days === 1 ? ' day' : ' days') +
          ' at ' +
          m.times.join(', ') +
          ' IST',
      );
    }
    if (!prescriptionOnly && record.followUp)
      line('Follow-up requested for ' + when(record.followUp), true);
    section('Sign-off');
    line('Signed by Dr. ' + record.signedBy, true);
    line(dated(record.signedAt) + '   /   Revision ' + record.revision);
  } else if (v.receipt) {
    const r = v.receipt;
    section('Transaction');
    line('Receipt: ' + r.number, true);
    line('Transaction: ' + r.transaction);
    line(
      'Method: ' +
        (r.simulatedProvider
          ? r.simulatedProvider.toUpperCase() + ' SIMULATION'
          : r.method?.toUpperCase() || 'LOCAL TEST'),
    );
    if (r.providerReference) line('Simulated payment: ' + r.providerReference);
    if (r.refundReference) line('Refund reference: ' + r.refundReference);
    line('Paid on ' + dated(r.paidAt));
    if (r.serviceDate !== v.date) line('Originally booked for ' + when(r.serviceDate));
    if (r.refundedAt) line('Refunded in full on ' + dated(r.refundedAt), true);
    section('Payment breakdown');
    const moneyRow = (key: string, amount: number) => {
      doc
        .setTextColor('#172e4d')
        .setFont('helvetica', 'normal')
        .setFontSize(11)
        .text(key, 18, y)
        .text(inr(amount), 192, y, { align: 'right' });
      y += 10;
    };
    moneyRow('Video consultation', r.amount);
    if (r.refundedAt) moneyRow('Refund', -r.amount);
    doc.setFillColor('#e5f7fd').roundedRect(18, y - 4, 174, 17, 2, 2, 'F');
    doc
      .setFont('helvetica', 'bold')
      .setFontSize(13)
      .setTextColor('#0d5572')
      .text('Net paid', 23, y + 6)
      .text(inr(r.refundedAt ? 0 : r.amount), 187, y + 6, { align: 'right' });
    y += 24;
    if (r.sandbox) line('Test transaction. No real funds transferred.');
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor('#cfdeeb').line(18, 278, 192, 278);
    doc
      .setTextColor('#536379')
      .setFont('helvetica', 'normal')
      .setFontSize(9)
      .text('HEALTHSYNC    /    FICTIONAL DATA    /    NOT FOR CLINICAL USE', 18, 285)
      .text('Page ' + i + ' of ' + pages, 192, 285, { align: 'right' });
  }
  const prefix = record ? (prescriptionOnly ? 'prescription-' : 'visit-') + record.revision : 'receipt';
  doc.save(prefix + '-' + v.id + '.pdf');
}
