// Tells the page whether accounts and payments are switched on, and gives it the PUBLIC Supabase settings.
// Only the URL and the publishable key are sent: both are meant to be public. Secret keys never leave the server.
const { PLANS, env, accountsOn, paymentsOn } = require('./_lib');

module.exports = function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  const plans = Object.entries(PLANS).map(([id, p]) => ({ id, name: p.name, credits: p.credits, label: p.label, note: p.note, best: !!p.best, monthly: !!p.monthly }));
  res.status(200).json(accountsOn()
    ? { accounts: true, payments: paymentsOn(), supabaseUrl: env('SUPABASE_URL'), supabaseKey: env('SUPABASE_PUBLISHABLE_KEY'), plans }
    : { accounts: false, payments: false, plans });
};
