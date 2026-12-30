import { useState } from 'react';
import { FileText, Paperclip } from 'lucide-react';
import { api, appointment, stamp, useAction, useClinic, when } from '../api';
import { Dialog, Problem } from '../ui';
import type { Visit } from '../types';
import { readDocument, suggestFields } from './intakeDocument';

function Upload({ v, close }: { v: Visit; close: () => void }) {
  const [text, setText] = useState('');
  const [review, setReview] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const { run, busy, error, clear } = useAction();
  const fields = suggestFields(text);
  const choose = async (file: File) => {
    setFileError('');
    setReading(true);
    try {
      setText(await readDocument(file));
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'Please paste the document text.');
    } finally {
      setReading(false);
    }
  };
  return (
    <Dialog title={review ? 'Review your document' : 'Add a visit document'} close={close}>
      {review ? (
        <form
          className="stack document-form"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await api(appointment(v.id, 'preparation'), { ...data, body: text, reviewed: acknowledged });
              close();
            });
          }}
        >
          <p>
            Review the highlighted lines. For dates with slashes, we read the day first. Correct any mistakes
            before sharing.
          </p>
          <div className="document-preview prose">
            {fields.lines.map((line, i) => (
              <div key={i}>{fields.source.has(i) ? <mark>{line}</mark> : line || ' '}</div>
            ))}
          </div>
          <label>
            Document title
            <input
              name="title"
              defaultValue={fields.title}
              required
              maxLength={120}
              placeholder="e.g. Previous visit note"
            />
          </label>
          <div className="document-fields">
            <label>
              Document date
              <input type="date" defaultValue={fields.documentDate} name="documentDate" />
            </label>
            <label>
              Reference number
              <input name="reference" defaultValue={fields.reference} maxLength={120} />
            </label>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              required
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            I reviewed the text and details. Share them with my doctor for this visit.
          </label>
          <Problem error={error} />
          <div className="wrap">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setReview(false);
                setAcknowledged(false);
                clear();
              }}
              disabled={busy}
            >
              Edit text
            </button>
            <button className="primary" disabled={busy || !acknowledged}>
              Share with Dr. {v.doctor.name}
            </button>
          </div>
        </form>
      ) : (
        <div className="stack document-form">
          <p>
            Use a fictional referral or previous visit note. Your browser reads the file locally. Only text
            and details you confirm will be shared.
          </p>
          <label>
            Read a file
            <input
              type="file"
              accept=".txt,.md,.pdf"
              disabled={reading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void choose(file);
              }}
            />
          </label>
          <small>Text, Markdown or selectable-text PDF · 3 MB · 6 pages maximum. No scanned images.</small>
          {reading && <p role="status">Reading text on this device…</p>}
          <Problem error={fileError} />
          <label>
            Document text
            <textarea
              rows={6}
              placeholder="Paste or edit text before sharing"
              disabled={reading}
              value={text}
              maxLength={8000}
              onPaste={(e) => {
                const { selectionStart, selectionEnd } = e.currentTarget;
                const added = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').length;
                if (text.length + added - (selectionEnd - selectionStart) > 8000) {
                  e.preventDefault();
                  setFileError('Text too long. Paste an excerpt of up to 8,000 characters.');
                }
              }}
              onChange={(e) => {
                setFileError('');
                setText(e.target.value);
              }}
            />
          </label>
          <small>{text.length} / 8,000 characters · One document per visit</small>
          <button
            className="primary"
            disabled={reading || !text.trim() || !!fileError}
            onClick={() => setReview(true)}
          >
            Review details
          </button>
        </div>
      )}
    </Dialog>
  );
}

export function VisitDocument({ v, viewOnly = false }: { v: Visit; viewOnly?: boolean }) {
  const { me } = useClinic();
  const [opened, setOpened] = useState<'add' | 'read' | 'remove'>();
  const { run, busy, error, clear } = useAction();
  const doc = v.preparation;
  const editable = !viewOnly && me.role === 'patient' && ['confirmed', 'reserved'].includes(v.status);
  const close = () => {
    setOpened(undefined);
    clear();
  };
  if (me.role === 'admin' || (!doc && !editable)) return null;
  if (!doc)
    return (
      <>
        <button className="link" onClick={() => setOpened('add')}>
          <Paperclip /> Add document
        </button>
        {opened === 'add' && <Upload v={v} close={close} />}
      </>
    );
  return (
    <>
      <button className="link document-link" onClick={() => setOpened('read')}>
        <FileText />
        {doc.title}
      </button>
      {opened && (
        <Dialog title={doc.title} close={close}>
          <div className="stack">
            <p>Patient-provided · Unverified · Shared {stamp(doc.filedAt)} IST</p>
            {(doc.reference || doc.documentDate) && (
              <div className="wrap">
                {doc.documentDate && <strong>{when(doc.documentDate)}</strong>}
                {doc.reference && <small>Ref. {doc.reference}</small>}
              </div>
            )}
            {me.role === 'doctor' ? (
              <ReportReader doc={doc} />
            ) : (
              <div className="document-preview prose">{doc.body}</div>
            )}
            {editable &&
              (opened === 'remove' ? (
                <>
                  <p>Remove the shared text from this visit? Your doctor may already have read it.</p>
                  <div className="wrap">
                    <button className="secondary" disabled={busy} onClick={() => setOpened('read')}>
                      Keep it
                    </button>
                    <button
                      className="primary destructive"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(appointment(v.id, 'preparation'), { filedAt: doc.filedAt }, 'DELETE');
                          close();
                        })
                      }
                    >
                      Confirm removal
                    </button>
                  </div>
                </>
              ) : (
                <button className="link danger" onClick={() => setOpened('remove')}>
                  Remove document
                </button>
              ))}
            <Problem error={error} />
          </div>
        </Dialog>
      )}
    </>
  );
}

function ReportReader({ doc }: { doc: NonNullable<Visit['preparation']> }) {
  const fields = suggestFields(doc.body);
  const pairs = [
    ['Title', fields.title, doc.title],
    ['Reference', fields.reference, doc.reference],
    ['Date', fields.documentDate, doc.documentDate],
  ];
  const results = fields.lines.flatMap((line, i) => {
    const match = line.match(
      /^\s*(test|result|units?|specimen|reference range|sample|findings|impression)\s*:\s*(.+)$/i,
    );
    if (!match) return [];
    fields.source.add(i);
    return [{ i, label: match[1], text: match[2] }];
  });
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,190px),1fr))',
        gap: 12,
        overflowWrap: 'anywhere',
      }}
    >
      <div>
        <b>Shared source text</b>
        <div className="document-preview prose">
          {fields.lines.map((line, i) => (
            <div key={i}>{fields.source.has(i) ? <mark>{line}</mark> : line || ' '}</div>
          ))}
        </div>
      </div>
      <div>
        <b>Local extraction</b>
        <small>Verify highlighted lines against the patient’s text.</small>
        {pairs.map(([key, value, shared]) => (
          <p key={key}>
            {key} · {value || 'Not extracted'}
            {value && value !== shared && <small>Patient entered · {shared || 'Blank'}</small>}
          </p>
        ))}
        {results.map((r) => (
          <p key={r.i}>
            {r.label} · {r.text}
            <small>Line {r.i + 1}</small>
          </p>
        ))}
      </div>
    </div>
  );
}
