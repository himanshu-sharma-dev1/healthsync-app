import { lazy, Suspense, useState } from 'react';
import { CalendarCheck2, CircleCheck, MessageCircle, Pill, ReceiptText, Sparkles } from 'lucide-react';
import { dateInClinic, stamp, today, useClinic, when } from '../api';
import type { Visit, Signed } from '../types';
import './aftercare.css';

const AskVisit = lazy(() => import('./AskVisit'));

export function Aftercare({ v, note }: { v: Visit; note: Signed }) {
  const { go } = useClinic();
  const [show, open] = useState(false);
  const pending = (v.doses || []).filter((d) => d.revision === note.revision && d.status === 'scheduled');
  const unreported = pending.filter(
    (d) => dateInClinic(d.at) === today() && Date.parse(d.at) <= Date.now(),
  );
  const next = pending.find((d) => Date.parse(d.at) > Date.now());
  const task = v.followUp;
  return (
    <section aria-label="Your care plan" className="aftercare">
      <div className="aftercare-head">
        <h2>
          <CircleCheck />
          Your care plan
        </h2>
        <button className="primary" onClick={() => open(true)}>
          <Sparkles />
          Ask about this visit
        </button>
      </div>
      <div className="aftercare-actions">
        {note.medicines.length > 0 && (
          <button onClick={() => go('medicines?visit=' + v.id)}>
            <Pill />
            <span>
              Medicine reminders
              <small>
                {unreported.length
                  ? unreported.length + ' unreported today'
                  : next
                    ? 'Next · ' + stamp(next.at) + ' IST'
                    : 'View schedule'}
              </small>
            </span>
          </button>
        )}
        {task && (
          <a href="#plan-followup">
            <CalendarCheck2 />
            <span>
              Follow-up
              <small>
                {task.bookedDate
                  ? task.status + ' · ' + when(task.bookedDate)
                  : task.status === 'due'
                    ? task.outreach.state === 'requested'
                      ? 'Help requested'
                      : 'Requested · ' + when(task.date)
                    : task.status}
              </small>
            </span>
          </a>
        )}
        <button onClick={() => go('messages?visit=' + v.id)}>
          <MessageCircle />
          <span>
            Message doctor<small>Visit conversation</small>
          </span>
        </button>
        {v.receipt && (
          <a href="#visit-receipt">
            <ReceiptText />
            <span>
              View receipt<small>Visit payment</small>
            </span>
          </a>
        )}
      </div>
      {show && (
        <Suspense fallback={<small role="status">Opening visit assistant…</small>}>
          <AskVisit v={v} note={note} close={() => open(false)} />
        </Suspense>
      )}
    </section>
  );
}
