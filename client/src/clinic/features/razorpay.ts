import { api, appointment } from '../api';

type TestOrder = { keyId: string; orderId: string; amount: number; currency: string };
type Callback = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type Checkout = new (options: {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  handler: (data: Callback) => void;
  modal: { ondismiss: () => void };
  theme: { color: string };
}) => { open: () => void };
declare global {
  interface Window {
    Razorpay?: Checkout;
  }
}

let loader: Promise<Checkout> | undefined;
function checkoutScript() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return (loader ??= new Promise<Checkout>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.referrerPolicy = 'no-referrer';
    const fail = () => {
      loader = undefined;
      script.remove();
      reject(new Error('Razorpay Checkout is unavailable. Your payment has not been verified.'));
    };
    const timeout = setTimeout(fail, 12000);
    script.onerror = () => {
      clearTimeout(timeout);
      fail();
    };
    script.onload = () => {
      clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    document.head.appendChild(script);
  }));
}

export async function openTestCheckout(visitId: string) {
  const Razorpay = await checkoutScript();
  const url = appointment(visitId, 'checkout');
  const order = await api<TestOrder>(url, {});
  if (!order.keyId.startsWith('rzp_test_')) throw new Error('This project only accepts test orders.');
  const response = await new Promise<Callback | undefined>((resolve) => {
    const modal = new Razorpay({
      name: 'Practice checkout',
      description: 'Test transaction',
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      theme: { color: '#087e7c' },
      handler: resolve,
      modal: { ondismiss: () => resolve(undefined) },
    });
    modal.open();
  });
  if (response) await api(url + '/verify', response);
}
