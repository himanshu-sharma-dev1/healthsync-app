import { useState } from 'react';
import { ArrowUpRight, CircleHelp, CirclePlay, ExternalLink } from 'lucide-react';
import { stamp, upcoming, useClinic } from '../api';
import { Dialog } from '../ui';
import type { Role } from '../types';

const guides: Record<Role, [string, string, string, string][]> = {
  patient: [
    ['Book a visit', 'Choose a doctor, reserve a time and try a test payment.', 'Find a doctor', 'book'],
    [
      'Prepare and join',
      'Add a fictional reason for the visit, check in and join video. In the other tab, sign in as the same doctor.',
      'Appointments',
      'appointments',
    ],
    [
      'After the visit',
      'Open your signed summary. You can download it, track a sample prescription and schedule a follow-up.',
      'My records',
      'records',
    ],
  ],
  doctor: [
    [
      'Meet the patient',
      'Choose an appointment in your queue. Review the intake, join the call and start the consultation.',
      'Appointments',
      'appointments',
    ],
    [
      'Review and sign',
      'Prepare a draft or write a note. Check the summary, instructions and any sample prescription before signing.',
      'Clinical records',
      'records',
    ],
    [
      'Coordinate a recheck',
      'Open a follow-up, check its owner and review the invitation before sending it.',
      'Follow-ups',
      'follow-ups',
    ],
  ],
  lab: [
    [
      'Process an order',
      'Choose a pending order, record collection, then enter and verify the example result.',
      'Open worklist',
      'home',
    ],
  ],
  pharmacy: [
    [
      'Review a prescription',
      'Record a partial handoff or mark an item as waiting for stock.',
      'View prescriptions',
      'home',
    ],
  ],
  admin: [
    [
      'Book at reception',
      'Find or register a fictional patient, select a slot and collect a test payment.',
      'Reception',
      'reception',
    ],
    [
      'Check a delayed payment',
      'At checkout, open Test options and choose Delayed confirmation. Review the payment and use Check payment.',
      'Payment review',
      'billing?view=review',
    ],
    [
      'Review the day',
      'Inspect attendance, waiting times and receipts. Open the date for the underlying appointments.',
      'Practice reports',
      'reports',
    ],
  ],
};
export function SandboxGuide() {
  const { me, visits, go, open, config } = useClinic();
  const [show, setShow] = useState(false);
  if (!config.sandbox || !me.demo) return null;
  const next = upcoming(visits)[0];
  const portals: Role[] = ['patient', 'doctor', 'admin', 'lab', 'pharmacy'];
  return (
    <>
      <button className="link demo-help" onClick={() => setShow(true)}>
        <CircleHelp />
        Demo guide
      </button>
      {show && (
        <Dialog title="Try a visit together" close={() => setShow(false)}>
          <div className="stack demo-steps">
            <p>
              Use fictional details. The five roles share a fictional clinic. No real money changes hands.
            </p>
            <a className="link" href={'/watch/#guide/' + me.role} target="_blank" rel="noopener noreferrer">
              <CirclePlay /> Watch this role in the full walkthrough <ExternalLink />
            </a>
            {next && (
              <button className="guide-next" onClick={() => open(next)}>
                <b>{me.role === 'patient' ? 'Dr. ' + next.doctor.name : next.patient.name}</b>
                <small>{stamp(next.start)} IST · Open appointment</small>
                <ArrowUpRight />
              </button>
            )}
            {guides[me.role].map(([name, body, button, url], i) => (
              <div className="demo-step" key={url}>
                <span aria-hidden="true">{i + 1}</span>
                <div>
                  <h3>{name}</h3>
                  <p>{body}</p>
                  <button className="link" onClick={() => go(url)}>
                    {button}
                    <ArrowUpRight />
                  </button>
                </div>
              </div>
            ))}
            <div className="rule" />
            <div>
              <h3>Try another role</h3>
              <p>
                Each link opens a separate sign-in tab.{' '}
                {config.requiresAccess ? 'Use the same private clinic code.' : ''}
              </p>
              <div className="wrap">
                {portals
                  .filter((role) => role !== me.role)
                  .map((role) => (
                    <a
                      className="secondary"
                      key={role}
                      target="_blank"
                      rel="noopener noreferrer"
                      href={'/login?portal=' + role}
                    >
                      Open {role} login <ExternalLink />
                    </a>
                  ))}
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
