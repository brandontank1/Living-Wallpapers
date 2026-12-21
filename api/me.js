// Returns the signed-in user's credits and plan.
const { accountsOn, getUser, getProfile } = require('./_lib');

module.exports = async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (!accountsOn()) return res.status(404).json({ error: 'Accounts are not set up yet.' });
  try {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Please log in.' });
    const p = await getProfile('id=eq.' + user.id);
    if (!p) return res.status(500).json({ error: 'Your account has no profile yet. Check the Supabase setup step.' });
    res.status(200).json({ email: user.email, credits: p.credits, plan: p.plan || null, canManage: !!p.stripe_customer_id });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not load your account.' });
  }
};
