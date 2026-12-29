import { useSearchParams } from 'react-router-dom';
import {
  BadgeIndianRupee,
  CalendarClock,
  ChevronRight,
  Download,
  ReceiptText,
  RotateCcw,
} from 'lucide-react';
import { money, stamp, title, useAction, useClinic, when } from '../api';
import { Avatar, Empty, Heading, Panel, Problem, Status } from '../ui';
import type { Visit } from '../types';
import { download } from './Documents';

const views: Record<string, (v: Visit) => boolean> = {
  all: () => true,
  receipts: (v) => Boolean(v.receipt),
  outstanding: (v) =>
    (v.status === 'reserved' ||
      (v.paymentMethod === 'desk' && !['cancelled', 'missed'].includes(v.status))) &&
    ['pending', 'failed'].includes(v.paymentStatus),
  review: (v) => v.paymentStatus === 'review' || !!v.refundRequested,
  refunded: (v) => v.paymentStatus === 'refunded',
};

export function Billing() {
  const { visits, open, me } = useClinic();
  const [params, setParams] = useSearchParams();
  const { run, busy, error } = useAction();
  const choice = params.get('view') || 'all';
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
      <Heading title={heading} sub="Test transactions in INR. No real money changes hands." />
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
                    {when(v.date)} · {title(v.status)}
                  </small>
                  {v.receipt && (
                    <small>
                      {v.refundRequested ? 'Refund requested · ' : ''}Paid {stamp(v.receipt.paidAt)}
                      {v.receipt.refundedAt ? ' · Refunded ' + stamp(v.receipt.refundedAt) : ''}
                    </small>
                  )}
                </span>
                <b>{money(v.amount)}</b>
                <Status value={v.paymentStatus} />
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
                  {filter === 'review' ? 'Review visit' : 'View visit'}
                </button>
              )}
            </div>
          );
        })}
      </Panel>
    </>
  );
}
