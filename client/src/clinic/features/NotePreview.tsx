import { when } from '../api';
import type { Draft, Signed } from '../types';

export function NotePreview({ note }: { note: Draft }) {
  return (
    <div className="note-preview">
      <div>
        <small>Visit summary</small>
        <p className="prose">{note.summary || 'No summary yet'}</p>
      </div>
      <div>
        <small>Patient instructions</small>
        <p className="prose">{note.instructions || 'No instructions yet'}</p>
      </div>
      <div>
        <small>Prescription</small>
        {!note.medicines.length && <p>No medicines listed</p>}
        {note.medicines.map((m, i) => (
          <div key={i} className="note-item">
            <b>{m.name || 'Untitled medicine'}</b>
            <p className="prose">{m.instructions}</p>
            <small>
              {m.times.join(', ')} IST · {m.days} {m.days === 1 ? 'day' : 'days'}
              {m.start && ' from ' + when(m.start)}
            </small>
          </div>
        ))}
      </div>
      <div>
        <small>Follow-up date</small>
        <p>{note.followUp ? when(note.followUp) : 'No follow-up requested'}</p>
      </div>
    </div>
  );
}

export function Changes({ before, after }: { before: Signed; after: Draft }) {
  // Both versions come from the server after a successful save.
  const scheduleChanged = JSON.stringify(before.medicines) !== JSON.stringify(after.medicines);
  const changes = [
    before.summary !== after.summary && 'Visit summary',
    before.instructions !== after.instructions && 'Patient instructions',
    scheduleChanged && 'Prescription',
    before.followUp !== after.followUp && 'Follow-up date',
  ].filter(Boolean);
  return (
    <div className="hint">
      <b>Changes to revision {before.revision}</b>
      <p>{changes.join(' · ') || 'The visit details are unchanged.'}</p>
      {scheduleChanged ? (
        <p>Signing replaces pending medicine reminders. Previous reports stay in the history.</p>
      ) : before.medicines.length ? (
        <p>Existing medicine reminders will stay in place.</p>
      ) : null}
      <details>
        <summary>Previous signed version</summary>
        <NotePreview note={before} />
      </details>
    </div>
  );
}
