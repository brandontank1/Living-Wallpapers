// Opens Stripe's own page where a subscriber can cancel or update their card.
const { paymentsOn, getUser, getProfile, stripe, liveCustomer, siteUrl } = require('./_lib');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!paymentsOn()) return res.status(503).json({ error: 'Payments are not set up yet.' });
  try {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Please log in first.' });
    const p = await getProfile('id=eq.' + user.id);
    const customer = p && await liveCustomer(p.stripe_customer_id);
    if (!customer) return res.status(400).json({ error: 'You have no purchases yet.' });
    const s = await stripe('billing_portal/sessions', { customer, return_url: siteUrl(req) + '/' });
    res.status(200).json({ url: s.url });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not open the billing page. Check the Stripe customer portal is switched on.' });
  }
};
