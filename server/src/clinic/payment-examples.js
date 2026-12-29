import { razorpayCaptured, stripeTransaction } from './payment-evidence.js';
import { check } from './common.js';

// Offline exercises write provider-shaped examples only to SandboxCharge.
// There is no network or merchant credential here. Real gateway paths never
// call this code, including on timeouts or rejected payment callbacks.
function order(provider, id) {
  return (provider === 'stripe' ? 'cs_test_demo' : 'order_demo') + id;
}

export function exampleEvent(provider, id, amount, currency, approved) {
  const session = order(provider, id);
  if (provider === 'razorpay')
    return {
      id: 'pay_demo' + id,
      order_id: session,
      amount,
      currency,
      status: approved ? 'captured' : 'failed',
      captured: approved,
      amount_refunded: 0,
    };
  const pi = 'pi_demo' + id;
  currency = currency.toLowerCase();
  return {
    id: session,
    client_reference_id: id,
    mode: 'payment',
    livemode: false,
    currency,
    amount_total: amount,
    status: approved ? 'complete' : 'open',
    payment_status: approved ? 'paid' : 'unpaid',
    payment_intent: approved
      ? {
          id: pi,
          livemode: false,
          currency,
          amount_received: amount,
          status: 'succeeded',
          latest_charge: {
            payment_intent: pi,
            livemode: false,
            currency,
            amount,
            amount_captured: amount,
            amount_refunded: 0,
            captured: true,
            paid: true,
            status: 'succeeded',
          },
        }
      : null,
  };
}
export function checkedExampleReference(v, attempt, event) {
  const { provider, id } = attempt;
  const expected = {
    amount: v.amount,
    currency: v.currency,
    checkout: { session: order(provider, id), attempt: id },
  };
  const accepted =
    provider === 'stripe'
      ? stripeTransaction(expected, event)
      : razorpayCaptured(expected, event) && { id: event.id };
  check(
    accepted && !accepted.refunded && accepted.id === (provider === 'stripe' ? 'pi_demo' : 'pay_demo') + id,
    409,
    'No matching test evidence. Keep this example under review.',
  );
  return accepted.id;
}
