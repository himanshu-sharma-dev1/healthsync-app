# Test payments and receipts

[Try a visit](MVP_WALKTHROUGH.md) · [Technical map](CLINIC_STRUCTURE.md) · [What was verified](VERIFICATION.md)

**Book a visit without any payment keys.** Reserve a time, leave **Quick pay** selected and press **Pay**. The patient sees **Appointment confirmed**, a **View receipt** link and the next check-in step. **Payments** keeps the visit date and time, payment status and downloadable receipt together.

Both sign-in modes have three built-in options. **Quick pay** uses the clinic's own payment record. **Card** simulates a Stripe checkout. **UPI** simulates a Razorpay payment. All three stay inside HealthSync, use fictional funds and require no card details, UPI ID or merchant account. The optional external test pages are off.

## Try a failed checkout, then recover it

1. Open **Find care → Start a visit**, choose a doctor and reserve an available time. The clinic obtains the fee from the doctor and holds the slot for 15 minutes. All appointment times use IST.
2. Choose **Card**. Open **Test options → Test outcome**, select **Declined** and press **Pay**. The visit stays unconfirmed. There is no receipt. The outcome resets to **Approved** for the next attempt.
3. Select **Delayed confirmation** and press **Pay**. The server records the transaction but withholds the immediate result. Refresh the visit. It should still be under review and a second checkout should be unavailable.
4. Open **Payments → Review → Review payment** as the patient, or the same booking in **Admin → Billing → Payments**. Match the appointment time and choose **Check payment**. One successful check confirms the appointment. Compare the receipt number in both workspaces.
5. Download the receipt, then cancel the simulated booking before the consultation starts. The slot is released and the same receipt shows a full refund with zero net paid. Cancelling an unpaid reservation instead shows **No charge** and creates no receipt.
6. On another reservation choose **UPI** and pay the test amount. Compare the Razorpay simulation label and reference on the new receipt. Steps 2–5 also work with UPI.

If a payment reply is lost and the visit cannot refresh, checkout hides the payment controls. Reconnect and use **Check payment**. This reloads the saved appointment without sending another payment. A payment still under review needs a check against its original transaction.

[![Example Stripe simulation on a reserved visit](clinic/payment.png)](clinic/payment.png)

## How a payment is verified

The appointment owns its fee, currency, hold and receipt. The client sends an outcome, optional provider and a request ID to `POST /appointments/:id/pay`. Endpoint paths here are relative to the active API. See [Deployment boundaries](CLINIC_STRUCTURE.md#deployment-boundaries).

- The visit enters review before the charge is written. A second request cannot start a fresh checkout while review is pending. Reusing the same request ID with a different provider or outcome is rejected.
- A separate local ledger keeps the attempt, amount in paise, currency and visit. `POST /appointments/:id/reconcile` reads that attempt. The server requires a matching settled result with a payment time before issuing a receipt. Missing or conflicting evidence stays under review. An operator may need to investigate a missing ledger write.
- A delayed test transaction survives a reload or restart. Review also blocks cancellation and rescheduling. The ordinary expiry job only releases pending or failed holds.
- The receipt and appointment state are saved together. Reports distinguish service date from the date of payment or refund. The PDF is fetched from the current authorized visit. It labels simulations separately from reception collections and external test payments.

See [billing](../server/src/clinic/billing.js), [simulated provider events](../server/src/clinic/payment-examples.js), [evidence checks](../server/src/clinic/payment-evidence.js) and [checkout UI](../client/src/clinic/features/Checkout.tsx).

## Pay at reception

For this path, use an individual patient account and an individual admin account. **Pay at reception** reserves the appointment with a balance due. Reception enters the method, a fictional reference and explicit confirmation of collection. Only then is a receipt available. For a cancellation, the patient can request a refund and reception records the return with its own reference. This demonstration records a human confirmation. It does not connect to a bank or a cash register.

## Optional external test adapters

If Payments says **Local test payments only**, the deployment has no configured merchant checkout. Leave the private files absent for the built-in examples. The external paths are included for a developer with a test merchant account. Keep fictional input throughout.

| Provider | Domain configuration read at startup | Browser entry |
| --- | --- | --- |
| Stripe | `.clinic/private/stripe.json` with `secretKey` beginning with `sk_test_` and `origin` equal to the exact browser origin without a trailing slash | **Open Stripe Test Mode** |
| Razorpay | `.clinic/private/razorpay.json` with a `keyId` beginning with `rzp_test_` and the corresponding `secret` | **Open Razorpay Test Mode** |

On the iktaratech.com domain deployment, run one of these from the project root in a private interactive terminal as the host operator. Enter only test credentials at the hidden prompts.

```sh
python3 scripts/connect-test-payments.py stripe
python3 scripts/connect-test-payments.py razorpay
```

The helper installs one new configuration, refuses to overwrite existing files and restarts the clinic service. Run it between visits. It checks the format locally. To verify merchant access, reload and reserve a fictional visit, select **Provider checkout**, complete a provider test payment, then reload and verify the receipt. **Quick pay**, **Card** and **UPI** in the local section always simulate. A provider error never initiates a local payment.

The Compose domain profile sets `CLINIC_STRIPE_FILE` and `CLINIC_RAZORPAY_FILE`. Files live outside Git, under the operator's private `.clinic` directory. They must be readable by the unprivileged clinic process. Restart the clinic after changing them and check the two config endpoints. The browser reads booleans named `stripePayment`, `onlinePayment` (Razorpay) and `testPayments` (built-in). A shared domain installation reads the same optional merchant configuration for both processes. Use a dedicated test deployment if the shared examples should have no external checkout. The application rejects live-key prefixes.

### Stripe Checkout

The original app read `STRIPE_SECRET_KEY` from its server environment. The [current adapter](../server/src/clinic/stripe.js) reads the private test configuration above and creates a hosted card session from a random attempt ID and the exact fee. Only the server needs the [Stripe test secret](https://docs.stripe.com/keys). Keep it out of client code and version control. Stripe supplies the hosted page. The browser stores a local pointer to the visit and returns to Payments. A redirect alone never issues a receipt.

The server retrieves the [Checkout Session](https://docs.stripe.com/api/checkout/sessions/retrieve) with the PaymentIntent and latest charge expanded. It matches the saved test session, payment mode, attempt, amount, currency and paid status and verifies the succeeded intent and captured charge. Partial or mismatched refunds require review. Before abandoning an open unpaid session it [expires the session](https://docs.stripe.com/api/checkout/sessions/expire) and reads it again. A paid session must be reconciled.

### Razorpay Checkout

The [Razorpay adapter](../server/src/clinic/razorpay.js) creates the order on the server. The browser loads the standard checkout only when requested. Following the [integration steps](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), the server verifies the callback signature using its stored order ID. It then [fetches the payment](https://razorpay.com/docs/api/payments/fetch-with-id/) and checks the ID, captured state, amount, currency, order and refund amount. An authorization alone does not settle a visit. If the callback was lost, recovery looks for exactly one matching capture among [payments for that order](https://razorpay.com/docs/api/orders/fetch-payments/).

### Recovery limits

The patient or administrator can refresh a transaction. A confirmed full test refund from the provider can close an eligible booking before the consultation starts. The clinic does not initiate external refunds. A missing browser return can leave a checkout under review until someone rechecks it. A stale checkout, partial refund or ambiguous provider result deserves manual investigation before any retry.

These adapters use explicit reconciliation. A real billing service would need independent provider notifications, event deduplication, unattended reconciliation, accounting controls and merchant acceptance tests. [Stripe's fulfillment guidance](https://docs.stripe.com/checkout/fulfillment) explains why depending on the return page alone misses events. The old Square and Stripe routes in the hackathon prototype are outside the active clinic.

## Reproduce the tests

Run [the clinic checks](CLINIC_STRUCTURE.md#repeatable-verification). [API tests](../server/test/practice.integration.js) use controlled payment responses and [browser tests](../client/e2e-practice/payments.spec.ts) exercise the hosted return, checkout script, reception, receipts, both simulations and refunds. [Restart testing](../server/test/persistence.js) separately verifies recovery from a delayed local result. None of those tests places a real order.
