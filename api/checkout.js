// Starts a Stripe Checkout page for one of the credit plans and returns its address.
const { PLANS, paymentsOn, getUser, getProfile, updateProfile, stripe, liveCustomer, siteUrl, readJson } = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!paymentsOn()) return res.status(503).json({ error: 'Payments are not set up yet.' });
  const plan = PLANS[readJson(req).plan];
  if (!plan) return res.status(400).json({ error: 'Unknown plan.' });
  try {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Please log in first.' });
    const profile = await getProfile('id=eq.' + user.id);
    if (!profile) return res.status(500).json({ error: 'Your account has no profile yet.' });
    if (plan.monthly && profile.plan) return res.status(400).json({ error: 'You already have the monthly plan. Use Manage plan to change it.' });

    // One Stripe customer per account, so monthly renewals can be matched back to the right person.
    // A customer saved while testing doesn't exist in live mode, so make a fresh one then.
    let customer = await liveCustomer(profile.stripe_customer_id);
    if (!customer) {
      customer = (await stripe('customers', { email: user.email, metadata: { user_id: user.id } })).id;
      await updateProfile(user.id, { stripe_customer_id: customer });
    }

    const site = siteUrl(req);
    const id = Object.keys(PLANS).find(k => PLANS[k] === plan);
    const session = await stripe('checkout/sessions', {
      mode: plan.monthly ? 'subscription' : 'payment',
      customer,
      client_reference_id: user.id,
      success_url: site + '/?paid=1',
      cancel_url: site + '/?paid=0',
      line_items: { 0: { quantity: 1, price_data: {
        currency: plan.currency,
        unit_amount: plan.price,
        product_data: { name: 'Living Wallpapers ' + plan.name + ' (' + plan.credits + ' credits' + (plan.monthly ? ' a month' : '') + ')' },
        recurring: plan.monthly ? { interval: 'month' } : undefined
      } } },
      metadata: { user_id: user.id, plan: id, credits: plan.credits },
      // Copied onto the payment, so a later refund knows how many credits it covered.
      payment_intent_data: plan.monthly ? undefined : { metadata: { user_id: user.id, plan: id, credits: plan.credits } },
      subscription_data: plan.monthly ? { metadata: { user_id: user.id, plan: id, credits: plan.credits } } : undefined
    });
    res.status(200).json({ url: session.url });
  } catch (e) {
    console.error(e);
    // Stripe's own reason (keys are never included in it) makes setup problems easy to spot.
    res.status(500).json({ error: 'Could not start checkout. ' + String(e.message || '').replace(/^Stripe [\w\/]+ failed: /, '') });
  }
};
