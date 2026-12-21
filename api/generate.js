// Living Wallpapers AI backend (Vercel serverless function).
// The browser sends { prompt, tier } and this streams back the wallpaper's HTML as plain text.
// Secrets live in Vercel > Settings > Environment Variables, never in this file:
//   AI_PROVIDER        "deepseek" (default) or "anthropic"
//   DEEPSEEK_API_KEY   your DeepSeek key (when AI_PROVIDER is deepseek)
//   ANTHROPIC_API_KEY  your Claude key (when AI_PROVIDER is anthropic)
// Optional: AI_MODEL / AI_MODEL_PRO to override the model names below.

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

const MAX_TOKENS = 16000;        // caps cost per wallpaper
const MAX_PROMPT_CHARS = 70000;  // a remix sends the old wallpaper, so allow room for it

const SYSTEM = 'You write interactive live desktop wallpapers as one self-contained HTML file. ' +
  'Reply with ONLY the complete HTML document, from <!DOCTYPE html> to </html>. No markdown fences, no explanation.';

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  const tier = body.tier === 'complex' ? 'complex' : 'default';
  if (prompt.length < 6) return res.status(400).json({ error: 'Describe your wallpaper first.' });
  if (prompt.length > MAX_PROMPT_CHARS) return res.status(400).json({ error: 'That request is too long.' });

  const name = (process.env.AI_PROVIDER || 'deepseek').toLowerCase();
  const p = PROVIDERS[name];
  if (!p) return res.status(500).json({ error: 'AI_PROVIDER must be deepseek or anthropic.' });
  const key = process.env[p.keyVar];
  if (!key) return res.status(500).json({ error: 'The server has no ' + p.keyVar + ' set yet.' });
  const model = (tier === 'complex' ? process.env.AI_MODEL_PRO : process.env.AI_MODEL) || p.models[tier];

  let upstream;
  try {
    upstream = name === 'anthropic'
      ? await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: MAX_TOKENS, stream: true, system: SYSTEM,
            messages: [{ role: 'user', content: prompt }] })
        })
      : await fetch('https://api.deepseek.com/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          body: JSON.stringify({ model, max_tokens: MAX_TOKENS, stream: true, thinking: { type: 'disabled' },
            messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }] })
        });
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the AI service.' });
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    console.error('AI error', upstream.status, detail.slice(0, 500));
    const msg = upstream.status === 401 ? 'The API key was rejected. Check it in Vercel.'
      : upstream.status === 402 ? 'The AI account is out of credit.'
      : upstream.status === 429 ? 'Too many requests right now. Try again in a minute.'
      : 'The AI service returned an error (' + upstream.status + ').';
    return res.status(upstream.status === 429 ? 429 : 502).json({ error: msg });
  }

  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });

  // Read the server-sent events and pass only the generated text to the browser.
  const reader = upstream.body.getReader();
  const dec = new TextDecoder();
  let buf = '', truncated = false;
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
        if (text) res.write(text);
      }
    }
    if (truncated) res.write('\n<!--LW_TRUNCATED-->');
  } catch (e) {
    console.error('Stream error', e);
    res.write('\n<!--LW_ERROR:The AI stopped partway. Please try again.-->');
  }
  res.end();
};

function safeJson(s) { try { return JSON.parse(s); } catch (e) { return null; } }
