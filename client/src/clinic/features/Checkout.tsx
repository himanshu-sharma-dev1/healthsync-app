import { useEffect, useState } from 'react';
import { CreditCard, Download, ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { api, appointment, money, stamp, time, useAction, useClinic } from '../api';
import { Dialog, Panel, PaymentStatus, Problem } from '../ui';
import type { Visit } from '../types';
import { openTestCheckout } from './razorpay';
import './checkout.css';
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
      <span>Held until {time(expiresAt)} IST</span>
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

const methods = [
  { id: '', label: 'Quick pay', detail: 'HealthSync', Icon: Zap },
  { id: 'stripe', label: 'Card', detail: 'Stripe simulation', Icon: CreditCard },
  { id: 'razorpay', label: 'UPI', detail: 'Razorpay simulation', Icon: Smartphone },
] as const;

function BuiltInPayment({
  v,
  busy,
  run,
}: {
  v: Visit;
  busy: boolean;
  run: ReturnType<typeof useAction>['run'];
}) {
  const { me } = useClinic();
  const [provider, setProvider] = useState<(typeof methods)[number]['id']>('');
  const [scenario, setScenario] = useState('approved');
  const pay = async () => {
    const result = await api<Visit>(appointment(v.id, 'pay'), {
      scenario,
      provider: provider || undefined,
      requestId: crypto.randomUUID(),
    });
    // A simulated decline applies to this attempt only. The next tap retries normally.
    if (result.paymentStatus === 'failed') setScenario('approved');
  };
  return (
    <div className="test-payment">
      <fieldset disabled={busy} aria-label="Payment method">
        {methods.map(({ id, label, detail, Icon }) => (
          <label key={id}>
            <input
              type="radio"
              name="payment-method"
              value={id}
              checked={id === provider}
              onChange={() => setProvider(id)}
            />
            <Icon aria-hidden />
            <span>
              <b>{label}</b>
              <small>{detail}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="payment-note">
        <small>
          <ShieldCheck /> Test only · No real charge
        </small>
        <details>
          <summary>
            Test options{scenario === 'declined' ? ' · Decline' : scenario === 'delayed' ? ' · Delay' : ''}
          </summary>
          <label>
            Test outcome
            <select value={scenario} disabled={busy} onChange={(e) => setScenario(e.target.value)}>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
              <option value="delayed">Delayed confirmation</option>
            </select>
          </label>
        </details>
      </div>
      <button disabled={busy} className="primary wide" onClick={() => run(pay)}>
        {me.role === 'admin' ? 'Collect' : 'Pay'} {money(v.amount)}
      </button>
    </div>
  );
}

export function Checkout({ v }: { v: Visit }) {
  const { me, config, go, retryVisits } = useClinic();
  const [cancel, setCancel] = useState(false);
  const { run, busy, error, clear } = useAction();
  const stripe = v.paymentMethod === 'stripe';
  const online = stripe || v.paymentMethod === 'razorpay';
  const gateway = stripe ? 'stripe' : 'checkout';
  const label = stripe ? 'Stripe' : 'Razorpay';
  const simulation = v.testProvider === 'stripe' ? 'Stripe' : v.testProvider === 'razorpay' ? 'Razorpay' : '';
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
  const hosted = me.role === 'patient' && (config.stripePayment || config.onlinePayment);
  const review = v.paymentStatus === 'review';
  const canPay = me.role !== 'doctor' && v.status === 'reserved' && !review;
  const canMove = ['reserved', 'confirmed'].includes(v.status) && !review;
  const check = () => run(() => api(appointment(v.id, online ? gateway + '/recover' : 'reconcile'), {}));
  const local = config.sandbox && !config.requiresAccess;
  // A saved payment can outlive its response. Stop showing stale pay controls
  // until the clinic can read the appointment again.
  if (retryVisits && canOperate && v.status === 'reserved')
    return (
      <Panel title="Payment status unavailable">
        <p>Reconnect and check this appointment before trying again. Checking won’t start a new payment.</p>
        <button className="primary spaced wide" disabled={busy} onClick={retryVisits}>
          Check payment
        </button>
      </Panel>
    );
  return (
    <Panel
      title={canPay ? (local ? 'Sandbox checkout' : 'Confirm your appointment') : 'Billing'}
      action={<PaymentStatus v={v} />}
    >
      <div className="split">
        <span>Consultation fee</span>
        <strong>{money(v.amount)}</strong>
      </div>
      {canPay && (
        <div className="stack spaced">
          {v.expiresAt && <Hold expiresAt={v.expiresAt} />}
          {v.paymentStatus === 'failed' && (
            <Problem error="Payment declined. Your slot is still held. Try again or change the payment method." />
          )}
          {hosted && (
            <section className="gateway-options" aria-label="Provider checkout">
              <small>Provider checkout · Test funds only</small>
              <div>
                {config.stripePayment && (
                  <button disabled={busy} className="secondary" onClick={() => run(openStripe)}>
                    <CreditCard /> Open Stripe Test Mode
                  </button>
                )}
                {config.onlinePayment && (
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() => run(() => openTestCheckout(v.id))}
                  >
                    <Smartphone /> Open Razorpay Test Mode
                  </button>
                )}
              </div>
            </section>
          )}
          {canTest && (
            <>
              <small className="local-payment-label">
                {hosted ? 'Or simulate locally' : 'Local simulation · No bank transaction'}
              </small>
              <BuiltInPayment v={v} busy={busy} run={run} />
            </>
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
            Check the original payment to confirm this visit. This won’t start another payment.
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
          <div id="visit-receipt" tabIndex={-1} className="receipt-summary">
            <small>
              {online
                ? label + ' test'
                : desk
                  ? 'Reception · ' + v.receipt.method?.toUpperCase()
                  : simulation
                    ? simulation + ' simulation'
                    : 'HealthSync test'}{' '}
              receipt · {stamp(v.receipt.paidAt)} IST
            </small>
            <b>{v.receipt.number}</b>
            {v.receipt.refundedAt && (
              <small>
                Refunded {stamp(v.receipt.refundedAt)} IST · Net paid {money(0)}
              </small>
            )}
          </div>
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
