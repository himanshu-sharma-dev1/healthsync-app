import { useEffect, useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { api, appointment, money, stamp, time, useAction, useClinic } from '../api';
import { Dialog, Panel, Problem, Status } from '../ui';
import type { Visit } from '../types';
import { openTestCheckout } from './razorpay';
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
  const [provider, setProvider] = useState('');
  const stripe = v.paymentMethod === 'stripe';
  const online = stripe || v.paymentMethod === 'razorpay';
  const gateway = stripe ? 'stripe' : 'checkout';
  const label = stripe ? 'Stripe' : 'Razorpay';
  const simulation =
    v.testProvider === 'stripe' ? 'Stripe' : v.testProvider === 'razorpay' ? 'Razorpay' : '';
  const openStripe = async () => {
    const { url } = await api<{ url: string }>(appointment(v.id, 'stripe'), {});
    if (!url.startsWith('https://checkout.stripe.com/')) throw Error('Unable to open Stripe Test Mode.');
    sessionStorage.setItem('hs-stripe-return', v.id);
    window.location.assign(url);
  };
  const desk = v.paymentMethod === 'desk';
  const external = !!v.receipt?.method;
  const canOperate = me.role !== 'doctor';
  const canTest = config.testPayments || config.sandbox;
  const review = v.paymentStatus === 'review';
  const canPay = me.role !== 'doctor' && v.status === 'reserved' && !review;
  const canMove = ['reserved', 'confirmed'].includes(v.status) && !review;
  const check = () => run(() => api(appointment(v.id, online ? gateway + '/recover' : 'reconcile'), {}));
  const local = config.sandbox && !config.requiresAccess;
  return (
    <Panel
      title={canPay ? (local ? 'Sandbox checkout' : 'Confirm your appointment') : 'Billing'}
      action={<Status value={v.paymentStatus} />}
    >
      <div className="split">
        <span>Consultation fee</span>
        <strong>{money(v.amount)}</strong>
      </div>
      {canPay && (
        <div className="stack spaced">
          {v.expiresAt && <Hold expiresAt={v.expiresAt} />}
          <small>
            <ShieldCheck /> Personal project · No real money will be charged.
          </small>
          {v.paymentStatus === 'failed' && (
            <Problem error="Payment declined. Your reservation is still pending." />
          )}
          {config.stripePayment && me.role === 'patient' && (
            <button disabled={busy} className="primary" onClick={() => run(openStripe)}>
              Open Stripe Test Mode
            </button>
          )}
          {config.onlinePayment && me.role === 'patient' && (
            <button disabled={busy} className="primary" onClick={() => run(() => openTestCheckout(v.id))}>
              Open Razorpay Test Mode
            </button>
          )}
          {canTest && (
            <div className="test-payment">
              <label>
                Test flow
                <select
                  aria-label="Test flow"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  <option value="">Clinic test ledger</option>
                  <option value="stripe">Stripe simulation</option>
                  <option value="razorpay">Razorpay simulation</option>
                </select>
              </label>
              {provider && (
                <small>
                  {provider === 'stripe' ? 'Stripe paid session' : 'Razorpay captured order'} · Local
                  simulation only. No provider connection.
                </small>
              )}
              <label>
                {local ? 'Sandbox payment outcome' : 'Local test checkout'}
                <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
                  <option value="approved">Approved</option>
                  <option value="declined">Declined</option>
                  <option value="delayed">Delayed confirmation</option>
                </select>
              </label>
              <button
                disabled={busy}
                className="primary wide"
                onClick={() =>
                  run(() =>
                    api(appointment(v.id, 'pay'), {
                      scenario,
                      provider: provider || undefined,
                      requestId: crypto.randomUUID(),
                    }),
                  )
                }
              >
                {me.role === 'admin' ? 'Collect' : 'Pay'} {money(v.amount)}
              </button>
            </div>
          )}
          {!config.sandbox && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => run(() => api(appointment(v.id, 'at-desk'), {}))}
            >
              Pay at reception
            </button>
          )}
        </div>
      )}
      {review && (
        <div className="stack spaced">
          <p>
            {online
              ? label + ' test order open.'
              : simulation
                ? simulation + ' simulation pending.'
                : 'Waiting for confirmation.'}{' '}
            Check the original transaction before trying again.
          </p>
          {canOperate && (
            <>
              <button className="primary" disabled={busy} onClick={check}>
                Check payment
              </button>
              {online && (
                <>
                  {me.role === 'patient' && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => run(stripe ? openStripe : () => openTestCheckout(v.id))}
                    >
                      Resume test checkout
                    </button>
                  )}
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => run(() => api(appointment(v.id, gateway + '/abandon'), {}))}
                  >
                    Close unpaid order
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
      {desk && !v.receipt && !['cancelled', 'missed'].includes(v.status) && (
        <p className="spaced">Reserved for payment at reception. No payment has been recorded.</p>
      )}
      {v.receipt && (
        <div className="stack spaced">
          <small>
            {online
              ? label + ' test'
              : desk
                ? 'Reception · ' + v.receipt.method?.toUpperCase()
                : simulation
                  ? simulation + ' simulation'
                  : 'Local test'}{' '}
            receipt · {stamp(v.receipt.paidAt)}
          </small>
          <button className="secondary" disabled={busy} onClick={() => run(() => download(v))}>
            <Download /> Download receipt
          </button>
          {canOperate && online && v.paymentStatus === 'paid' && (
            <button className="link" disabled={busy} onClick={check}>
              Refresh test refund status
            </button>
          )}
          {external &&
            canOperate &&
            !config.sandbox &&
            v.status === 'confirmed' &&
            v.paymentStatus === 'paid' &&
            (v.refundRequested ? (
              <p>Refund requested. The appointment remains confirmed until the full refund is recorded.</p>
            ) : (
              <button
                className="link"
                disabled={busy}
                onClick={() => run(() => api(appointment(v.id, 'refund-request'), {}))}
              >
                Request cancellation & refund
              </button>
            ))}
        </div>
      )}
      {desk &&
        me.role === 'admin' &&
        ((!v.receipt && ['confirmed', 'in-progress', 'completed'].includes(v.status)) ||
          v.refundRequested) && <DeskPayment v={v} />}
      {canMove && (
        <>
          <div className="rule" />
          <div className="wrap">
            <button className="link" onClick={() => go('move/' + v.id)}>
              Reschedule
            </button>
            <button
              hidden={external}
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
          <p>This releases the slot.{v.receipt ? ' Your test payment will be refunded in full.' : ''}</p>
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

function DeskPayment({ v }: { v: Visit }) {
  const { busy, error, run } = useAction();
  const refund = !!v.refundRequested;
  return (
    <form
      className="stack spaced desk-form"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        run(() =>
          api(appointment(v.id, refund ? 'refund' : 'collection'), {
            ...fields,
            ...(refund ? { returned: true } : { received: true }),
          }),
        );
      }}
    >
      <b>{refund ? 'Record test refund' : 'Record test collection'}</b>
      {!refund && (
        <label>
          Payment method
          <select name="method">
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="upi">UPI</option>
          </select>
        </label>
      )}
      <label>
        {refund ? 'Refund reference' : 'Collection reference'}
        <input
          required
          name="reference"
          maxLength={120}
          autoComplete="off"
          placeholder="Test reference only"
        />
      </label>
      <label className="checkbox">
        <input required type="checkbox" />
        Confirm {money(v.amount)} {refund ? 'returned in this example' : 'received in this example'}
      </label>
      <Problem error={error} />
      <button disabled={busy} className="primary">
        {refund ? 'Record refund' : 'Record collection'}
      </button>
    </form>
  );
}
