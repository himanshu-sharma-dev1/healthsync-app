import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BadgeIndianRupee,
  CalendarClock,
  ChevronRight,
  Download,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import { api, appointment, money, noCharge, stamp, title, useAction, useClinic, when } from '../api';
import { Avatar, Empty, Heading, Panel, PaymentStatus, Problem } from '../ui';
import type { Visit } from '../types';
import { download } from './Documents';

const views: Record<string, (v: Visit) => boolean> = {
  all: () => true,
  receipts: (v) => Boolean(v.receipt),
  outstanding: (v) =>
    (v.status === 'reserved' || (v.paymentMethod === 'desk' && !noCharge(v))) &&
    ['pending', 'failed'].includes(v.paymentStatus),
  review: (v) => v.paymentStatus === 'review' || !!v.refundRequested,
  refunded: (v) => v.paymentStatus === 'refunded',
};

export function Billing() {
  const { visits, open, me, go, config } = useClinic();
  const [params, setParams] = useSearchParams();
  const { run, busy, error } = useAction();
  const result = params.get('stripe');
  useEffect(() => {
    if (me.role !== 'patient' || !['return', 'cancel'].includes(result || '')) return;
    const id = sessionStorage.getItem('hs-stripe-return');
    if (!id || !visits.some((v) => v.id === id && v.paymentMethod === 'stripe')) return;
    sessionStorage.removeItem('hs-stripe-return');
    if (result === 'cancel') {
      go('visit/' + id);
      return;
    }
    void run(async () => {
      await api(appointment(id, 'stripe/recover'), {});
      go('visit/' + id);
    });
  }, [result, visits, me.role]);
  const choice = params.get('view') || (result ? 'review' : 'all');
  const filter = Object.hasOwn(views, choice) ? choice : 'all';
  const rows = visits.filter(views[filter]);
  const total = (status: Visit['paymentStatus']) =>
    money(visits.filter((v) => v.paymentStatus === status).reduce((sum, v) => sum + v.amount, 0));
  const heading =
    me.role === 'doctor'
      ? 'Consultation earnings'
      : me.role === 'patient'
        ? 'Payments & receipts'
        : 'Clinic payments';
  return (
    <>
      <Heading
        title={heading}
        sub={
          me.role === 'patient' && !config.stripePayment && !config.onlinePayment
            ? 'Local test payments only. Stripe and Razorpay are not connected.'
            : 'Test transactions in INR. No real money changes hands.'
        }
      />
      {result && (
        <p className="hint">
          {busy
            ? 'Checking the saved Stripe session…'
            : 'A return from Stripe needs payment verification. Check the original visit before retrying.'}
        </p>
      )}
      <div className="balances">
        <Panel>
          <span className="tile">
            <BadgeIndianRupee />
          </span>
          <div>
            <small>{me.role === 'patient' ? 'Amount paid' : 'Paid consultation fees'}</small>
            <strong>{total('paid')}</strong>
          </div>
        </Panel>
        <Panel>
          <span className="tile">
            <CalendarClock />
          </span>
          <div>
            <small>Awaiting verification</small>
            <strong>{visits.filter(views.review).length}</strong>
          </div>
        </Panel>
        <Panel>
          <span className="tile">
            <RotateCcw />
          </span>
          <div>
            <small>Amount refunded</small>
            <strong>{total('refunded')}</strong>
          </div>
        </Panel>
      </div>
      <Panel title="Payment history">
        <div className="tabs payment-filters">
          {Object.keys(views).map((view) => (
            <button
              key={view}
              aria-pressed={filter === view}
              onClick={() => setParams(view === 'all' ? {} : { view })}
            >
              {title(view)}
            </button>
          ))}
        </div>
        <Problem error={error} />
        {!rows.length && (
          <Empty icon={ReceiptText} title="No payments in this view">
            <small>Confirmed payments and refunds include a downloadable receipt.</small>
          </Empty>
        )}
        {rows.map((v) => {
          const who = me.role === 'patient' ? v.doctor : v.patient;
          return (
            <div className="item payment-row" key={v.id}>
              <button className="payment-detail" onClick={() => open(v)}>
                <Avatar name={who.name} />
                <span className="grow">
                  <b>
                    {me.role === 'patient' ? 'Dr. ' : ''}
                    {who.name}
                  </b>
                  <small>
                    {me.role === 'admin' ? 'Dr. ' + v.doctor.name + ' · ' : ''}
                    {when(v.date)} · {v.time} IST · {title(v.status)}
                    {v.testProvider
                      ? ' · ' + (v.testProvider === 'stripe' ? 'Stripe' : 'Razorpay') + ' simulation'
                      : v.paymentMethod && v.paymentMethod !== 'desk'
                        ? ' · ' + (v.paymentMethod === 'stripe' ? 'Stripe' : 'Razorpay') + ' test'
                        : ''}
                  </small>
                  {v.receipt && (
                    <small>
                      {v.refundRequested ? 'Refund requested · ' : ''}Paid {stamp(v.receipt.paidAt)}
                      {v.receipt.refundedAt ? ' · Refunded ' + stamp(v.receipt.refundedAt) : ''}
                    </small>
                  )}
                </span>
                <b>{money(noCharge(v) ? 0 : v.amount)}</b>
                <PaymentStatus v={v} />
                <ChevronRight />
              </button>
              {v.receipt ? (
                <button
                  className="secondary small-action"
                  disabled={busy}
                  onClick={() => run(() => download(v))}
                >
                  <Download />
                  Download receipt
                </button>
              ) : (
                <button className="secondary small-action" onClick={() => open(v)}>
                  {v.paymentStatus === 'review'
                    ? 'Review payment'
                    : v.status === 'reserved' && me.role !== 'doctor'
                      ? 'Finish payment'
                      : 'View visit'}
                </button>
              )}
            </div>
          );
        })}
      </Panel>
    </>
  );
}
