// Shared helpers for the account and payment functions.
// Files in api/ whose names start with "_" are not turned into web addresses by Vercel.
//
// Settings live in Vercel > Settings > Environment Variables, never in this file:
//   SUPABASE_URL              e.g. https://abcd1234.supabase.co
//   SUPABASE_PUBLISHABLE_KEY  the public key (sb_publishable_... or the older "anon" key)
//   SUPABASE_SECRET_KEY       the private key (sb_secret_... or the older "service_role" key)
//   STRIPE_SECRET_KEY         sk_test_... while testing, sk_live_... when taking real money
//   STRIPE_WEBHOOK_SECRET     whsec_... from the Stripe webhook you create

// The three credit plans. Prices are in pence. Change them here and redeploy.
const PLANS = {
  starter: { name: 'Starter', credits: 10, price: 299, currency: 'gbp', label: '£2.99', note: 'Try a few wallpapers' },
  popular: { name: 'Popular', credits: 50, price: 999, currency: 'gbp', label: '£9.99', note: 'Best value, 20p each', best: true },
  creator: { name: 'Creator', credits: 150, price: 1499, currency: 'gbp', label: '£14.99 / month', note: '150 credits every month, cancel any time', monthly: true }
};

const env = k => (process.env[k] || '').trim();
const accountsOn = () => !!(env('SUPABASE_URL') && env('SUPABASE_PUBLISHABLE_KEY') && env('SUPABASE_SECRET_KEY'));
const paymentsOn = () => accountsOn() && !!env('STRIPE_SECRET_KEY');

// ---------- Supabase ----------
function adminHeaders(extra) {
  const key = env('SUPABASE_SECRET_KEY');
  const h = { apikey: key, 'content-type': 'application/json' };
  if (key.startsWith('eyJ')) h.authorization = 'Bearer ' + key; // older service_role keys are JWTs
  return Object.assign(h, extra || {});
}
const sbUrl = path => env('SUPABASE_URL').replace(/\/+$/, '') + path;

// Returns the signed-in user ({id, email}) from the "Authorization: Bearer <token>" header, or null.
async function getUser(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return null;
  const r = await fetch(sbUrl('/auth/v1/user'), { headers: { apikey: env('SUPABASE_PUBLISHABLE_KEY'), authorization: 'Bearer ' + m[1] } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && u.id ? { id: u.id, email: u.email || '' } : null;
}

async function rpc(fn, args, signal) {
  const r = await fetch(sbUrl('/rest/v1/rpc/' + fn), { method: 'POST', headers: adminHeaders(), body: JSON.stringify(args), signal });
  if (!r.ok) throw new Error('Supabase ' + fn + ' failed: ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 300));
  return r.json();
}

async function getProfile(filter) {
  const r = await fetch(sbUrl('/rest/v1/profiles?select=*&limit=1&' + filter), { headers: adminHeaders() });
  if (!r.ok) throw new Error('Supabase profile read failed: ' + r.status);
  const rows = await r.json();
  return rows[0] || null;
}

async function updateProfile(id, fields) {
  const r = await fetch(sbUrl('/rest/v1/profiles?id=eq.' + encodeURIComponent(id)), {
    method: 'PATCH', headers: adminHeaders({ prefer: 'return=minimal' }), body: JSON.stringify(fields)
  });
  if (!r.ok) throw new Error('Supabase profile update failed: ' + r.status);
}

// spend_credits returns the new balance, or null when the user has too few credits.
const spendCredits = (uid, amount) => rpc('spend_credits', { uid, amount });
// add_credits ignores a repeated event_id, so a retried Stripe event never pays twice.
const addCredits = (uid, amount, eventId) => rpc('add_credits', { uid, amount, event_id: eventId });

// Gives credits back after a failed wallpaper. Tries a few times, and the shared event id means it can only
// count once. Returns true when saved; never throws.
async function refundCredits(uid, amount, eventId) {
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise(r => setTimeout(r, 1000 * i));
    try {
      await rpc('add_credits', { uid, amount, event_id: eventId }, AbortSignal.timeout(5000));
      return true;
    } catch (e) { console.error('Refund try ' + (i + 1) + ' failed', uid, amount, eventId, e); }
  }
  return false;
}

// ---------- Stripe ----------
function form(obj, prefix, out) {
  out = out || [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? prefix + '[' + k + ']' : k;
    if (typeof v === 'object') form(v, key, out);
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.join('&');
}

async function stripe(path, params, method) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method: method || 'POST',
    headers: { authorization: 'Bearer ' + env('STRIPE_SECRET_KEY'), 'content-type': 'application/x-www-form-urlencoded' },
    body: params ? form(params) : undefined
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('Stripe ' + path + ' failed: ' + ((data.error && data.error.message) || r.status)), { status: r.status });
  return data;
}

// The saved Stripe customer, if it still exists in the current mode. A customer made with test keys
// doesn't exist once live keys are in use (and the other way round), so that counts as none.
async function liveCustomer(id) {
  if (!id) return null;
  try {
    const c = await stripe('customers/' + encodeURIComponent(id), null, 'GET');
    return c.deleted ? null : c.id;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

// ---------- small helpers ----------
function siteUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return proto + '://' + (req.headers['x-forwarded-host'] || req.headers.host);
}
function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}

module.exports = { PLANS, env, accountsOn, paymentsOn, getUser, getProfile, updateProfile, spendCredits, addCredits, refundCredits, stripe, liveCustomer, siteUrl, readJson };
