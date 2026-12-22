// Stripe calls this address after a payment. It checks the message really came from Stripe,
// then adds credits to the right account. Each Stripe event is only ever counted once.
const crypto = require('crypto');
const { PLANS, env, getProfile, updateProfile, addCredits, stripe } = require('./_lib');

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

    // Refunds (full or partial) take back the matching share of the credits that payment bought.
    if (ev.type === 'charge.refunded' && o.customer) await takeBackCredits(ev, o);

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

// How many credits a charge bought: from the payment's own note when it has one,
// otherwise by matching the amount paid to a plan's price.
async function creditsBought(charge) {
  let meta = charge.metadata || {};
  if (!meta.credits && charge.payment_intent) {
    try { meta = (await stripe('payment_intents/' + encodeURIComponent(charge.payment_intent), null, 'GET')).metadata || {}; }
    catch (e) { console.error('Could not read payment', charge.payment_intent, e.message); }
  }
  if (Number(meta.credits) > 0) return Number(meta.credits);
  const plan = Object.values(PLANS).find(p => p.price === charge.amount && p.currency === charge.currency);
  return plan ? plan.credits : 0;
}

async function takeBackCredits(ev, charge) {
  const p = await getProfile('stripe_customer_id=eq.' + encodeURIComponent(charge.customer));
  if (!p) return console.error('Refund for unknown customer', charge.customer);
  const bought = await creditsBought(charge);
  if (!bought || !charge.amount) return console.error('Refund: could not tell how many credits charge', charge.id, 'bought');

  // Each refund event says how much has been refunded in total so far, and how much before it.
  const share = cents => Math.round(bought * Math.min(cents, charge.amount) / charge.amount);
  const before = (ev.data.previous_attributes && ev.data.previous_attributes.amount_refunded) || 0;
  const owed = share(charge.amount_refunded) - share(before);
  if (owed <= 0) return;

  // Credits already spent can't be taken back: take what's left and never go below zero.
  const take = Math.min(owed, p.credits);
  if (take < owed) console.warn('Refund on', charge.id, ':', owed - take, 'credits were already spent by', p.id);
  if (take > 0) await addCredits(p.id, -take, ev.id);
}

// Stripe's signature check needs the exact bytes it sent.
module.exports.config = { api: { bodyParser: false } };
