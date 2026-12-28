// Living Wallpapers AI backend (Vercel serverless function).
// The browser sends { prompt, tier } and this streams back the wallpaper's HTML as plain text.
// Secrets live in Vercel > Settings > Environment Variables, never in this file:
//   AI_PROVIDER        "deepseek" (default) or "anthropic"
//   DEEPSEEK_API_KEY   your DeepSeek key (when AI_PROVIDER is deepseek)
//   ANTHROPIC_API_KEY  your Claude key (when AI_PROVIDER is anthropic)
// Optional: AI_MODEL / AI_MODEL_PRO to override the model names below.
// When the Supabase settings are present (see api/_lib.js), only signed-in users with credits can generate:
// credits are taken before the AI starts and given back if it fails, is cut off or is cancelled.

const crypto = require('crypto');
const { waitUntil } = require('@vercel/functions');
const { accountsOn, getUser, spendCredits, refundCredits } = require('./_lib');

const PROVIDERS = {
  deepseek: {
    keyVar: 'DEEPSEEK_API_KEY',
    models: { default: 'deepseek-flash', complex: 'deepseek-v4-pro' }
  },
  anthropic: {
    keyVar: 'ANTHROPIC_API_KEY',
    models: { default: 'claude-haiku-5-5', complex: 'claude-sonnet-5-5' }
  }
};

const MAX_TOKENS = 24000;        // caps cost per wallpaper (includes the AI's planning)
// Vercel kills this function at 300 seconds (maxDuration in vercel.json), and a killed function can't give
// credits back. So stop the AI ourselves before that, leaving time to refund and tell the visitor.
const TIME_LIMIT_MS = 265000;
const MAX_PROMPT_CHARS = 70000;  // a remix sends the old wallpaper, so allow room for it

const TOO_SLOW = 'This one took too long to paint, so we stopped it. Try again or use a simpler idea.';

// Example wallpaper the AI is shown as the quality bar.
const EXAMPLE = "<!DOCTYPE html>\n<html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Watcher Orb</title>\n<style>\n/* VOICE occasion, a calm living wallpaper\n   IDEA a celestial eye floating in a nebula, quietly watching your cursor\n   PICTURE full-screen canvas: aurora haze, parallax stars, glass orb whose iris follows the pointer\n   COLOUR midnight indigo ground, violet and teal haze, iris rose to cyan\n   TYPE none, pure picture\n   LAYOUT orb dead centre, nothing near the edges so desktop icons and taskbar stay clear */\n:root{color-scheme:dark}\nhtml,body{margin:0;height:100%;background:#06041a;overflow:hidden;cursor:default}\ncanvas{position:fixed;inset:0;width:100%;height:100%;display:block}\n</style>\n</head><body>\n<canvas id=\"c\" aria-label=\"Animated nebula wallpaper with a glowing orb in the centre whose iris follows the mouse\"></canvas>\n<script>\n{\nconst c=document.getElementById('c'),x=c.getContext('2d');\nlet W=0,H=0,dpr=1,stars=[],sparks=[],t=0;\nconst m={x:0,y:0,last:-1e9,on:false},gaze={x:0,y:0},lean={x:0,y:0};\nlet blink=1,nextBlink=4;\nlet s=7;const r=()=>(s=s*16807%2147483647)/2147483647;\nconst reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;\nconst resize=()=>{dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);\n s=7;stars=[];const n=Math.round(W*H/5000);\n for(let i=0;i<n;i++)stars.push({x:r()*W,y:r()*H,z:.2+r()*.8,p:r()*6.28,h:r()<.15?'#ffd6f5':r()<.3?'#bdf3ff':'#ffffff'});};\nconst ro=new ResizeObserver(resize);ro.observe(document.body);resize();\naddEventListener('pointermove',e=>{m.x=e.clientX;m.y=e.clientY;m.last=t;m.on=true;\n if(sparks.length<140)for(let i=0;i<2;i++)sparks.push({x:m.x,y:m.y,vx:(Math.random()-.5)*.6,vy:(Math.random()-.5)*.6-.2,l:1,h:Math.random()<.5?'255,140,220':'120,230,255'});});\nconst blob=(cx,cy,rad,col,a)=>{const g=x.createRadialGradient(cx,cy,0,cx,cy,rad);g.addColorStop(0,`rgba(${col},${a})`);g.addColorStop(1,`rgba(${col},0)`);x.fillStyle=g;x.fillRect(cx-rad,cy-rad,rad*2,rad*2);};\nconst frame=()=>{t+=1/60;\n const cx=W/2,cy=H*.47,R=Math.min(W,H)*.13;\n // target: mouse, or a slow wander when idle\n let tx,ty;\n if(m.on&&t-m.last<5){tx=m.x;ty=m.y;}else{tx=cx+Math.cos(t*.31)*W*.3;ty=cy+Math.sin(t*.47)*H*.25;}\n const dx=tx-cx,dy=ty-cy,d=Math.hypot(dx,dy)||1,k=Math.min(1,d/(Math.min(W,H)*.45));\n gaze.x+=(dx/d*k-gaze.x)*.08;gaze.y+=(dy/d*k-gaze.y)*.08;\n lean.x+=(dx*.04-lean.x)*.05;lean.y+=(dy*.04-lean.y)*.05;\n // background\n const bg=x.createLinearGradient(0,0,W*.3,H);bg.addColorStop(0,'#07041c');bg.addColorStop(.55,'#140a36');bg.addColorStop(1,'#04122a');\n x.globalCompositeOperation='source-over';x.fillStyle=bg;x.fillRect(0,0,W,H);\n x.globalCompositeOperation='lighter';\n const big=Math.max(W,H);\n blob(W*(.25+.08*Math.sin(t*.07)),H*(.3+.1*Math.cos(t*.05)),big*.55,'120,50,220',.22);\n blob(W*(.78+.07*Math.cos(t*.06)),H*(.65+.08*Math.sin(t*.08)),big*.5,'0,170,190',.16);\n blob(W*(.55+.1*Math.sin(t*.04)),H*(.15+.06*Math.sin(t*.09)),big*.4,'230,60,170',.12);\n blob(cx,cy,R*5.5,'150,90,255',.14);\n // stars with parallax\n for(const st of stars){const px=st.x-gaze.x*30*st.z,py=st.y-gaze.y*30*st.z;\n  const a=.25+.6*st.z*(.6+.4*Math.sin(t*1.4+st.p));x.globalAlpha=a;x.fillStyle=st.h;\n  const sz=st.z*1.6;x.fillRect(px,py,sz,sz);}\n x.globalAlpha=1;\n // orbit rings\n const ox=cx+lean.x,oy=cy+lean.y;\n for(let ring=0;ring<2;ring++){const rr=R*(1.55+ring*.45),tilt=.28+gaze.y*.12,rot=-.35+gaze.x*.25+ring*.5,n=ring?70:50;\n  for(let i=0;i<n;i++){const a=i/n*6.283+t*(ring?.12:-.18);\n   const ex=Math.cos(a)*rr,ey=Math.sin(a)*rr*tilt;\n   const px=ox+ex*Math.cos(rot)-ey*Math.sin(rot),py=oy+ex*Math.sin(rot)+ey*Math.cos(rot);\n   const front=Math.sin(a)>0;if(!front)continue;\n   x.globalAlpha=.35+.5*Math.sin(a);x.fillStyle=ring?'#9ff0ff':'#ffb8ec';x.beginPath();x.arc(px,py,ring?1.3:1.8,0,6.283);x.fill();}}\n x.globalAlpha=1;\n // halo\n blob(ox,oy,R*2.2,'190,130,255',.35);\n x.globalCompositeOperation='source-over';\n // glass body\n const body=x.createRadialGradient(ox-R*.35,oy-R*.4,R*.1,ox,oy,R);\n body.addColorStop(0,'#3b2a78');body.addColorStop(.7,'#120a30');body.addColorStop(1,'#1d1450');\n x.fillStyle=body;x.beginPath();x.arc(ox,oy,R,0,6.283);x.fill();\n // iris\n nextBlink-=1/60;if(nextBlink<0){blink=Math.max(0,blink-.18);if(blink===0)nextBlink=3+Math.random()*5;}else blink=Math.min(1,blink+.12);\n x.save();x.beginPath();x.arc(ox,oy,R*.98,0,6.283);x.clip();\n const ix=ox+gaze.x*R*.42,iy=oy+gaze.y*R*.42,IR=R*.5;\n x.translate(ix,iy);x.scale(1-Math.abs(gaze.x)*.15,(1-Math.abs(gaze.y)*.15)*Math.max(.05,blink));\n const ir=x.createRadialGradient(0,0,IR*.1,0,0,IR);\n ir.addColorStop(0,'#fff6fd');ir.addColorStop(.25,'#ff7ad9');ir.addColorStop(.65,'#7c5cff');ir.addColorStop(.92,'#3fe0ff');ir.addColorStop(1,'rgba(63,224,255,0)');\n x.fillStyle=ir;x.beginPath();x.arc(0,0,IR,0,6.283);x.fill();\n x.strokeStyle='rgba(255,255,255,.18)';x.lineWidth=1;\n for(let i=0;i<36;i++){const a=i/36*6.283+t*.05;x.beginPath();x.moveTo(Math.cos(a)*IR*.3,Math.sin(a)*IR*.3);x.lineTo(Math.cos(a)*IR*.85,Math.sin(a)*IR*.85);x.stroke();}\n const pr=IR*(.26+.03*Math.sin(t*1.3));\n x.fillStyle='#0a0620';x.beginPath();x.arc(0,0,pr,0,6.283);x.fill();\n x.restore();\n // glass highlights\n x.fillStyle='rgba(255,255,255,.22)';x.beginPath();x.ellipse(ox-R*.38,oy-R*.48,R*.3,R*.14,-.6,0,6.283);x.fill();\n x.fillStyle='rgba(255,255,255,.6)';x.beginPath();x.arc(ox-R*.2,oy-R*.62,R*.04,0,6.283);x.fill();\n x.strokeStyle='rgba(200,170,255,.45)';x.lineWidth=1.5;x.beginPath();x.arc(ox,oy,R,0,6.283);x.stroke();\n // back half of rings drawn behind? draw front sparkles trail\n x.globalCompositeOperation='lighter';\n for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.x+=p.vx;p.y+=p.vy;p.l-=.018;\n  if(p.l<=0){sparks.splice(i,1);continue;}\n  x.fillStyle=`rgba(${p.h},${p.l*.8})`;x.beginPath();x.arc(p.x,p.y,1+2*p.l,0,6.283);x.fill();}\n x.globalCompositeOperation='source-over';\n if(!reduce)requestAnimationFrame(frame);\n};\nframe();\nif(reduce)addEventListener('pointermove',()=>requestAnimationFrame(frame));\n}\n</script>\n</body></html>";

// The art direction every wallpaper follows.
const SYSTEM = "You are the lead artist-engineer at a studio that sells premium live desktop wallpapers. You write each one as a single self-contained HTML file that people will leave running behind their work all day. It must look like a finished, expensive product: calm, clean, beautiful, and easy to live with. A flashy tech demo is a failure.\n\nPROCESS (do this silently, then output only the code)\n1. Pick ONE clear idea from the request and ONE focal subject. Everything else supports it.\n2. Choose a palette of 3 to 5 colours that belong together (for example deep indigo ground, violet and teal haze, one warm accent). Write them as constants and use only those, with alpha and blending for variety. No rainbow, no pure saturated primaries, no pure white fills over large areas.\n3. Plan 3 depth layers: a soft background (gradients, haze, large blurred glows), a midground (the subject), and a sparse foreground (a few drifting particles or highlights).\n4. Then write the code.\n\nLOOK\n- Composition: focal subject near the centre or on a third. Leave generous empty space. Keep the outer 12% of the screen quiet and darker so desktop icons and the taskbar stay readable.\n- Soft light: use radial gradients and globalCompositeOperation 'lighter' for glows; build depth with large, low-alpha shapes. Avoid hard 1px outlines everywhere, harsh contrast, busy patterns, dense random noise and flicker.\n- Restraint: fewer, better elements. A few hundred particles at most for 2D canvas, sized and faded by depth. Nothing jitters; everything eases.\n- NO text, labels, hints, titles, instructions, buttons, menus, clocks, FPS counters or UI of any kind, unless the request explicitly asks for one (a clock, a HUD). The wallpaper is pure picture.\n\nMOTION\n- Slow and continuous, like breathing: drift, orbit, sway, shimmer. Typical speeds are a few pixels per second; cycles of 5 to 30 seconds. Use sin/cos with different slow periods so it never visibly loops.\n- Use real elapsed time (performance.now deltas, clamped) so speed is the same on 60Hz and 144Hz screens.\n- No sudden flashes, strobing, screen shake or fast spinning.\n\nINTERACTION (subtle, rewarding, never required)\n- The scene gently notices the pointer: things lean, look, bend light or drift toward or away from it, always with smoothing (value += (target - value) * 0.05). Parallax of layers by depth.\n- One click or hold reaction that is beautiful (a soft ripple, a bloom of light, a gentle burst that settles). Cap anything that spawns so it cannot pile up.\n- After about 4 seconds without pointer movement, ease into an autonomous idle mode so it still looks alive.\n- Use pointermove and pointerdown on window. No hover hints.\n\nTECHNICAL (must all be true)\n- Full-window canvas with position:fixed; inset:0; html and body margin 0, overflow hidden, a dark background colour matching the palette so there is never a white flash.\n- Resize via a ResizeObserver or resize event; scale by devicePixelRatio capped at 2 and use setTransform. Positions are relative to width and height so it works at 16:9, ultrawide 21:9 and tall screens.\n- Generate stars, particles and other random layouts from a seeded random function so they are stable, and regenerate them on resize.\n- Performance: steady 60fps on a laptop. Pre-render static layers (background gradient, stars, haze) to an offscreen canvas and redraw only on resize. Do not create gradients inside per-particle loops; no shadowBlur in loops; no filter: blur on the main canvas every frame.\n- For a shader idea you may use raw WebGL with one inline fragment shader on a full-screen triangle, rendered at a reduced resolution if heavy. Never use libraries.\n- Honour prefers-reduced-motion by slowing everything to a fraction.\n- Any localStorage use must be inside try/catch. No sound, no audio, no fetch, no images, fonts or external URLs, no alert or prompt. No console errors.\n- Clean, readable code under about 400 lines: small named helper functions, constants at the top, a single requestAnimationFrame loop.\n\nOUTPUT\nReply with ONLY the complete HTML document, from <!DOCTYPE html> to </html>. No markdown fences, no explanation before or after.\n\nREFERENCE\nBelow is an example of the quality, calm and code style expected (a nebula with an orb whose iris follows the cursor). Do not copy its subject unless asked; match its polish, palette discipline, soft layered glow, smoothing, idle wander and absence of UI.\n" +
  '\n\n' + EXAMPLE;

// The page also sends its own older instructions in front of the request. Keep only the request itself,
// so the art direction above is the one the AI follows.
function cleanPrompt(p) {
  if (!/^You are (Wallspell|Living Wallpapers)/.test(p)) return p;
  const marks = ['\n\nHere is an existing wallpaper:', '\n\nStyle direction:', '\n\nThe wallpaper to create:'];
  const at = Math.min(...marks.map(m => p.indexOf(m)).filter(i => i >= 0));
  return Number.isFinite(at) ? p.slice(at).trim() : p;
}

// waitUntil keeps the function alive until the refund is saved, even if the visitor has already left.
module.exports = function handler(req, res) {
  const job = generate(req, res);
  waitUntil(job);
  return job;
};

async function generate(req, res) {
  const started = Date.now();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
  const prompt = typeof body.prompt === 'string' ? cleanPrompt(body.prompt) : '';
  const tier = body.tier === 'complex' ? 'complex' : 'default';
  if (prompt.length < 6) return res.status(400).json({ error: 'Describe your wallpaper first.' });
  if (prompt.length > MAX_PROMPT_CHARS) return res.status(400).json({ error: 'That request is too long.' });

  const name = (process.env.AI_PROVIDER || 'deepseek').toLowerCase();
  const p = PROVIDERS[name];
  if (!p) return res.status(500).json({ error: 'AI_PROVIDER must be deepseek or anthropic.' });
  const key = process.env[p.keyVar];
  if (!key) return res.status(500).json({ error: 'The server has no ' + p.keyVar + ' set yet.' });
  const model = (tier === 'complex' ? process.env.AI_MODEL_PRO : process.env.AI_MODEL) || p.models[tier];

  // Accounts: check who is asking and take their credits up front.
  let refund = async () => {};
  if (accountsOn()) {
    const cost = tier === 'complex' ? 2 : 1;
    let user, left;
    try {
      user = await getUser(req);
      if (!user) return res.status(401).json({ error: 'Please log in to create wallpapers.', code: 'login' });
      left = await spendCredits(user.id, cost);
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'Could not check your credits. Please try again.' });
    }
    if (left === null || left === undefined) return res.status(402).json({ error: 'Not enough credits.', code: 'credits' });
    res.setHeader('x-credits-left', String(left));
    let refunding = null; // shared, so every caller waits for the same single refund
    refund = () => refunding || (refunding = refundCredits(user.id, cost, 'refund:' + crypto.randomUUID()));
  }

  // If the visitor cancels or closes the page, stop the AI and give the credits back.
  const stop = new AbortController();
  let finished = false, timedOut = false;
  res.on('close', () => { if (!finished) stop.abort(); });
  const timer = setTimeout(() => { timedOut = true; stop.abort(); }, TIME_LIMIT_MS - (Date.now() - started));
  if (res.destroyed) stop.abort(); // they left while we were checking their credits

  let upstream;
  try {
    upstream = name === 'anthropic'
      ? await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: stop.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: MAX_TOKENS, stream: true, system: SYSTEM,
            messages: [{ role: 'user', content: prompt }] })
        })
      : await fetch('https://api.deepseek.com/chat/completions', {
          method: 'POST', signal: stop.signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          body: JSON.stringify({ model, max_tokens: MAX_TOKENS, stream: true, reasoning_effort: 'low', // more thinking than this makes the Pro model run past the time limit
            messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }] })
        });
  } catch (e) {
    clearTimeout(timer);
    finished = true;
    await refund();
    if (res.destroyed) return;
    return res.status(502).json({ error: timedOut ? TOO_SLOW : 'Could not reach the AI service.' });
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    console.error('AI error', upstream.status, detail.slice(0, 500));
    clearTimeout(timer);
    finished = true;
    await refund();
    if (res.destroyed) return;
    const msg = upstream.status === 401 ? 'The API key was rejected. Check it in Vercel.'
      : upstream.status === 402 ? 'The AI account is out of credit.'
      : upstream.status === 429 ? 'Too many requests right now. Try again in a minute.'
      : 'The AI service returned an error (' + upstream.status + ').';
    return res.status(upstream.status === 429 ? 429 : 502).json({ error: msg });
  }

  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });

  // The AI thinks before it writes. Send a blank line now and then so the quiet connection isn't dropped.
  res.write('\n');
  const heartbeat = setInterval(() => { if (!all) res.write('\n'); }, 15000);

  // Read the server-sent events and pass only the generated text to the browser.
  const reader = upstream.body.getReader();
  const dec = new TextDecoder();
  let buf = '', truncated = false, all = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        const ev = safeJson(data);
        if (!ev) continue;
        let text = '';
        if (name === 'anthropic') {
          if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') text = ev.delta.text;
          if (ev.type === 'message_delta' && ev.delta && ev.delta.stop_reason === 'max_tokens') truncated = true;
          if (ev.type === 'error') throw new Error((ev.error && ev.error.message) || 'AI error');
        } else {
          const ch = ev.choices && ev.choices[0];
          if (ch && ch.delta && ch.delta.content) text = ch.delta.content;
          if (ch && ch.finish_reason === 'length') truncated = true;
        }
        if (text) { all += text; res.write(text); }
      }
    }
    if (truncated) { await refund(); res.write('\n<!--LW_TRUNCATED-->'); }
    else if (!/<\/html>/i.test(all)) { await refund(); res.write('\n<!--LW_ERROR:No wallpaper came back this time.-->'); }
  } catch (e) {
    await refund();
    if (stop.signal.aborted && !timedOut) return; // the visitor cancelled
    console.error(timedOut ? 'Stopped at the time limit' : 'Stream error', model, all.length + ' characters written', e);
    res.write('\n<!--LW_ERROR:' + (timedOut ? TOO_SLOW : 'The AI stopped partway. Please try again.') + '-->');
  } finally {
    clearTimeout(timer);
    clearInterval(heartbeat);
  }
  finished = true;
  res.end();
}

function safeJson(s) { try { return JSON.parse(s); } catch (e) { return null; } }
