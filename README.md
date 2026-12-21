# Living Wallpapers

Describe any interactive wallpaper (cosmic, creatures, particles, shaders, scenes) and AI writes a live, mouse-reactive wallpaper you can preview, remix and download for Lively Wallpaper or Wallpaper Engine.

## What's in here

| File | What it is |
|---|---|
| `index.html` | The whole website: prompt box, style picker, live preview, credits, gallery, downloads. |
| `api/generate.js` | The AI backend (a Vercel serverless function). It streams the wallpaper code back to the page. |
| `vercel.json` | Gives the AI function up to 5 minutes to finish. |
| `.gitignore` | Keeps secrets (`.env`) out of GitHub. |

## Settings (Vercel > Settings > Environment Variables)

| Name | Value |
|---|---|
| `DEEPSEEK_API_KEY` | Your DeepSeek key. Required while using DeepSeek. |
| `AI_PROVIDER` | Optional. `deepseek` (default) or `anthropic`. |
| `ANTHROPIC_API_KEY` | Only when `AI_PROVIDER` is `anthropic`. |
| `AI_MODEL`, `AI_MODEL_PRO` | Optional model overrides. Defaults: `deepseek-flash` / `deepseek-v4-pro`, or `claude-haiku-5-5` / `claude-sonnet-5-5`. |

Each wallpaper is capped at 16,000 output tokens. Redeploy after changing any setting.

**Never put an API key in any file or commit it to GitHub.**

## Still mocked

Credits live in each visitor's browser and buying credits is fake, so anyone with the link can generate. Keep the AI account's balance small until accounts and real payments are added.
