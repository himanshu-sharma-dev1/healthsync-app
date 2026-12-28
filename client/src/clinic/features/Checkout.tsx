import { useEffect, useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { api, appointment, money, stamp, time, useAction, useClinic } from '../api';
import { Dialog, Panel, Problem, Status } from '../ui';
import type { Visit } from '../types';
import { download } from './Documents';

function Hold({ expiresAt }: { expiresAt: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
  return (
    <div className={'hold-timer' + (seconds < 120 ? ' ending' : '')}>
      <span>Slot held until {time(expiresAt)} IST</span>
      <b role="timer">
        {seconds
          ? String(Math.floor(seconds / 60)).padStart(2, '0') +
            ':' +
            String(seconds % 60).padStart(2, '0') +
            ' remaining'
          : 'Checking reservation…'}
      </b>
    </div>
  );
}

export function Checkout({ v }: { v: Visit }) {
  const { me, config, go } = useClinic();
  const [scenario, setScenario] = useState('approved');
  const [cancel, setCancel] = useState(false);
  const { run, busy, error, clear } = useAction();
  const review = v.paymentStatus === 'review';
  const canPay = me.role !== 'doctor' && v.status === 'reserved' && !review;
  const canMove = ['reserved', 'confirmed'].includes(v.status) && !review;
  return (
    <Panel title={canPay ? 'Sandbox checkout' : 'Billing'} action={<Status value={v.paymentStatus} />}>
      <div className="split">
        <span>Consultation fee</span>
        <strong>{money(v.amount)}</strong>
      </div>
      {canPay && (
        <div className="stack spaced">
          {v.expiresAt && <Hold expiresAt={v.expiresAt} />}
          <small>
            <ShieldCheck size={15} /> No real money will be charged.
          </small>
          <label>
            Sandbox payment outcome
            <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
              <option value="delayed">Delayed confirmation</option>
            </select>
          </label>
          {v.paymentStatus === 'failed' && (
            <Problem error="Payment declined. Your reservation is still pending." />
          )}
          <button
            disabled={busy || !config.sandbox}
            className="primary wide"
            onClick={() =>
              run(() => api(appointment(v.id, 'pay'), { scenario, requestId: crypto.randomUUID() }))
            }
          >
            {me.role === 'admin' ? 'Collect' : 'Pay'} {money(v.amount)}
          </button>
        </div>
      )}
      {review && (
        <div className="stack spaced">
          <p>Waiting for confirmation. Check the original transaction before trying again.</p>
          {me.role !== 'doctor' && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => run(() => api(appointment(v.id, 'reconcile'), {}))}
            >
              Check payment
            </button>
          )}
        </div>
      )}
      {v.receipt && (
        <div className="stack spaced">
          <small>Sandbox receipt · {stamp(v.receipt.paidAt)}</small>
          <button className="secondary" disabled={busy} onClick={() => run(() => download(v))}>
            <Download />
            Download receipt
          </button>
        </div>
      )}
      {canMove && (
        <>
          <div className="rule" />
          <div className="wrap">
            <button className="link" onClick={() => go('move/' + v.id)}>
              Reschedule
            </button>
            <button
              className="link danger"
              onClick={() => {
                clear();
                setCancel(true);
              }}
            >
              Cancel visit
            </button>
          </div>
        </>
      )}
      {!cancel && <Problem error={error} />}
      {cancel && (
        <Dialog title="Cancel this visit?" close={() => setCancel(false)}>
          <p>This releases the slot.{v.receipt ? ' Your sandbox payment will be refunded in full.' : ''}</p>
          <Problem error={error} />
          <div className="wrap spaced">
            <button className="secondary" onClick={() => setCancel(false)}>
              Keep visit
            </button>
            <button
              className="primary destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api(appointment(v.id, 'cancel'), {}, 'PATCH');
                  setCancel(false);
                })
              }
            >
              Confirm cancellation
            </button>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
