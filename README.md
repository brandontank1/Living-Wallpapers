# Living Wallpapers

Describe any interactive wallpaper (cosmic, creatures, particles, shaders, scenes) and AI writes a live, mouse-reactive wallpaper you can preview, remix and download for Lively Wallpaper or Wallpaper Engine.

## What's in here

| File | What it is |
|---|---|
| `index.html` | The whole website: prompt box, style picker, live preview, credits, gallery, downloads. |
| `api/generate.js` | The AI backend (a Vercel serverless function). It streams the wallpaper code back to the page. |
| `login.html` | Log in, sign up and password reset page. |
| `terms.html`, `privacy.html`, `refunds.html` | Terms, Privacy Policy and Refund Policy, styled by `legal.css`. Templates, not legal advice: fill in the yellow `[...]` details. |
| `account.js` | Sign-in state, credits and buying plans on the page. |
| `api/_lib.js` | Shared account and payment code, and the **credit plan prices**. |
| `api/config.js`, `api/me.js` | Tell the page whether accounts are on, and the user's credits. |
| `api/checkout.js`, `api/portal.js` | Open Stripe's checkout and billing pages. |
| `api/stripe-webhook.js` | Stripe calls this after a payment to add credits. |
| `supabase/setup.sql` | Creates the accounts tables in Supabase. |
| `SETUP-ACCOUNTS.md` | **Step-by-step guide** to switch on accounts and payments. |
| `vercel.json` | Gives the AI function up to 5 minutes to finish. |
| `.gitignore` | Keeps secrets (`.env`) out of GitHub. |

## Settings (Vercel > Settings > Environment Variables)

| Name | Value |
|---|---|
| `DEEPSEEK_API_KEY` | Your DeepSeek key. Required while using DeepSeek. |
| `AI_PROVIDER` | Optional. `deepseek` (default) or `anthropic`. |
| `ANTHROPIC_API_KEY` | Only when `AI_PROVIDER` is `anthropic`. |
| `AI_MODEL`, `AI_MODEL_PRO` | Optional model overrides. Defaults: `deepseek-flash` / `deepseek-v4-pro`, or `claude-haiku-5-5` / `claude-sonnet-5-5`. |

Accounts and payments add five more settings (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`). See [SETUP-ACCOUNTS.md](SETUP-ACCOUNTS.md).

Each wallpaper is capped at 16,000 output tokens. Redeploy after changing any setting.

**Never put an API key in any file or commit it to GitHub.**

## Demo mode

Until the Supabase settings are added, credits live in each visitor's browser and buying credits is fake, so anyone with the link can generate. Once they're added, only signed-in users with credits can generate, and credits are checked on the server.
