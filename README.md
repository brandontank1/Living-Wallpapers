# Living Wallpapers

Describe any interactive wallpaper (cosmic, creatures, particles, shaders, scenes) and AI writes a live, mouse-reactive wallpaper you can preview, remix and download for Lively Wallpaper or Wallpaper Engine.

## What's in here

| File | What it is |
|---|---|
| `index.html` | The whole website: prompt box, style picker, live preview, credits, gallery, downloads. Two sample wallpapers are built in. |
| `README.md` | This file. |
| `.gitignore` | Keeps secrets (`.env`) and build folders out of GitHub. |

## Status

- **Works now:** the page, samples, preview, full screen, downloads (.html and Lively/Wallpaper Engine .zip), and the credits UI.
- **Mocked:** credits live in the visitor's browser and buying credits is fake (tapping a pack adds them free).
- **Not built yet:** the AI backend. Outside claude.ai, the page sends generations to `POST /api/generate` and will show "The AI backend is not connected yet" until that exists.

## Next step: the AI backend (on Vercel)

Add one serverless function at `api/generate.js` that:

1. Receives `{ "prompt": "...", "tier": "default" | "complex" }`.
2. Checks the user has credits (needs accounts and a database later).
3. Calls the Claude API with the key stored in Vercel's **Environment Variables** (`ANTHROPIC_API_KEY`).
4. Returns `{ "text": "<full HTML>", "truncated": false }`.

**Never put an API key in `index.html` or commit it to GitHub.** Anyone can read the page's code.

## Hosting

1. Push this folder to a GitHub repo.
2. On vercel.com, "Add New Project", import the repo, and deploy. No build settings are needed; it's a static site.
