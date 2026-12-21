// Stripe calls this address after a payment. It checks the message really came from Stripe,
// then adds credits to the right account. Each Stripe event is only ever counted once.
const crypto = require('crypto');
const { PLANS, env, getProfile, updateProfile, addCredits } = require('./_lib');

function rawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function verify(raw, header, secret) {
  const parts = {};
  for (const kv of String(header || '').split(',')) {
    const [k, v] = kv.split('=');
    (parts[k] = parts[k] || []).push(v);
  }
  const t = parts.t && parts.t[0];
  if (!t || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(t + '.' + raw.toString('utf8')).digest('hex');
  return parts.v1.some(sig => sig && sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const secret = env('STRIPE_WEBHOOK_SECRET');
  if (!secret) return res.status(500).send('STRIPE_WEBHOOK_SECRET is not set.');
  const raw = await rawBody(req);
  if (!verify(raw, req.headers['stripe-signature'], secret)) return res.status(400).send('Bad signature.');

  let ev;
  try { ev = JSON.parse(raw.toString('utf8')); } catch (e) { return res.status(400).send('Bad JSON.'); }
  const o = ev.data && ev.data.object;

  try {
    // One-off credit packs.
    if (ev.type === 'checkout.session.completed' && o.mode === 'payment' && o.payment_status === 'paid') {
      const uid = (o.metadata && o.metadata.user_id) || o.client_reference_id;
      const plan = PLANS[o.metadata && o.metadata.plan];
      if (uid && plan) await addCredits(uid, plan.credits, ev.id);
    }

    // Monthly plan: every paid invoice (the first one and each renewal) adds the month's credits.
    const fromSub = o && (o.subscription || (o.parent && o.parent.type === 'subscription_details'));
    if (ev.type === 'invoice.paid' && fromSub && o.customer && o.amount_paid > 0) {
      const p = await getProfile('stripe_customer_id=eq.' + encodeURIComponent(o.customer));
      if (p) {
        await addCredits(p.id, PLANS.creator.credits, ev.id);
        if (p.plan !== 'creator') await updateProfile(p.id, { plan: 'creator' });
      } else console.error('invoice.paid for unknown customer', o.customer);
    }

    // Monthly plan cancelled or ended: keep their credits, stop the refills.
    if (ev.type === 'customer.subscription.deleted' && o.customer) {
      const p = await getProfile('stripe_customer_id=eq.' + encodeURIComponent(o.customer));
      if (p) await updateProfile(p.id, { plan: null });
    }
  } catch (e) {
    console.error('Webhook failed', ev.type, e);
    return res.status(500).send('Could not record the payment.'); // Stripe will retry
  }
  res.status(200).json({ received: true });
};

// Stripe's signature check needs the exact bytes it sent.
module.exports.config = { api: { bodyParser: false } };
