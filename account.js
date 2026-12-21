// Living Wallpapers accounts on the page: sign-in state, credits, buying plans.
// Used by index.html and login.html. When accounts are not set up on the server yet,
// mode stays 'demo' and the site keeps working the old way (credits in this browser).
(function () {
  const listeners = [];
  const A = window.LWAccount = {
    mode: 'demo',        // 'demo' or 'live'
    payments: false,
    plans: [],
    client: null,        // Supabase client (live mode only)
    user: null,          // { email, credits, plan, canManage } when signed in
    onChange(fn) { listeners.push(fn); fn(A); },
    async token() {
      if (!A.client) return null;
      const { data } = await A.client.auth.getSession();
      return data.session ? data.session.access_token : null;
    },
    async api(path, body) {
      const t = await A.token();
      const r = await fetch(path, {
        method: body ? 'POST' : 'GET',
        headers: Object.assign({ 'content-type': 'application/json' }, t ? { authorization: 'Bearer ' + t } : {}),
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: r.status });
      return data;
    },
    async refresh() {
      if (A.mode !== 'live') return emit();
      const t = await A.token();
      if (!t) { A.user = null; return emit(); }
      try { A.user = await A.api('/api/me'); }
      catch (e) { if (e.status === 401) A.user = null; else console.warn(e); }
      emit();
    },
    setCredits(n) { if (A.user) { A.user.credits = n; emit(); } },
    async buy(plan) { location.href = (await A.api('/api/checkout', { plan })).url; },
    async manage() { location.href = (await A.api('/api/portal', {})).url; },
    async signOut() { if (A.client) await A.client.auth.signOut(); A.user = null; emit(); },
    ready: null
  };
  function emit() { listeners.forEach(fn => { try { fn(A); } catch (e) { console.error(e); } }); }

  function loadSupabase() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
      s.onload = ok; s.onerror = () => bad(new Error('Could not load the sign-in library.'));
      document.head.append(s);
    });
  }

  A.ready = (async () => {
    let cfg;
    try {
      const r = await fetch('/api/config', { cache: 'no-store' });
      if (!r.ok) return A;
      cfg = await r.json();
    } catch (e) { return A; }
    A.plans = cfg.plans || [];
    if (!cfg.accounts) return A;
    await loadSupabase();
    A.client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    A.mode = 'live';
    A.payments = !!cfg.payments;
    // Run outside the callback: calling Supabase inside it can stall.
    A.client.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(A.refresh, 0); });
    await A.refresh();
    return A;
  })().catch(e => { console.error(e); return A; });
})();
