// Read both the original order and the settled transaction. Only the server
// constructs these expectations. Browser redirects and success flags are untrusted.
export function stripeMatches(v, s) {
  return (
    !!s &&
    s.id === v.checkout.session &&
    /^cs_test_/.test(s.id) &&
    s.mode === 'payment' &&
    s.livemode === false &&
    s.client_reference_id === v.checkout.attempt &&
    s.amount_total === v.amount &&
    s.currency === v.currency.toLowerCase()
  );
}

export function stripeTransaction(v, s) {
  if (!stripeMatches(v, s) || s.status !== 'complete' || s.payment_status !== 'paid') return null;
  const p = s.payment_intent,
    c = p?.latest_charge;
  if (
    !p ||
    !/^pi_[a-zA-Z0-9_]+$/.test(p.id) ||
    p.status !== 'succeeded' ||
    p.livemode !== false ||
    p.amount_received !== v.amount ||
    p.currency !== s.currency ||
    !c ||
    c.payment_intent !== p.id ||
    c.livemode !== false ||
    c.paid !== true ||
    c.captured !== true ||
    c.status !== 'succeeded' ||
    c.amount !== v.amount ||
    c.amount_captured !== v.amount ||
    c.currency !== s.currency
  )
    return null;
  if (c.amount_refunded === v.amount && c.refunded === true) return { id: p.id, refunded: true };
  if (c.amount_refunded !== 0 || c.refunded) return null;
  return { id: p.id, refunded: false };
}

export function razorpayMatches(v, p) {
  return (
    !!p &&
    p.order_id === v.checkout.session &&
    p.amount === v.amount &&
    p.currency === v.currency &&
    /^pay_[a-zA-Z0-9]{1,48}$/.test(p.id)
  );
}

export function razorpayCaptured(v, p) {
  return razorpayMatches(v, p) && p.status === 'captured' && p.captured === true && p.amount_refunded === 0;
}
