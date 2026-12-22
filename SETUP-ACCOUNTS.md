# Switching on accounts and payments

This gets login, saved credits and real payments working on your live site. It takes about 30 to 45 minutes.
You will set up two free services and paste a few settings into Vercel:

- **Supabase** stores the accounts and each person's credits (a database plus a ready-made login system).
- **Stripe** takes the card payments and tells your site when someone has paid.

**One rule for the whole guide:** every key goes into Vercel's settings, never into a file, GitHub or a chat.
Keys that start with `sb_secret_`, `sk_` or `whsec_` are like the password to your bank account.

Until you finish, the site keeps working exactly as it does today (demo credits in the browser). Nothing breaks halfway.

You will need your site's address. In Vercel, open your project and copy the domain shown at the top, for example `https://living-wallpapers.vercel.app`. Below it is called **YOUR-SITE**.

---

## Part 1: Supabase (accounts and credits), about 15 minutes

**How it works:** Supabase is a database in the cloud. When someone signs up, Supabase stores their email and a safely scrambled password. The setup script you'll run adds a `profiles` table: one row per person with their credit balance. Only your website's server is allowed to change credits, so nobody can give themselves free credits from their browser.

1. Go to [supabase.com](https://supabase.com) and click **Start your project**. Signing in with your GitHub account is easiest.
2. Click **New project**.
   - Name: `living-wallpapers`
   - Database password: click **Generate a password** and save it in your password manager. You won't need it for this guide.
   - Region: the one closest to your customers (for the UK, **West EU (London)** if offered, otherwise **West EU (Ireland)**).
   - Plan: **Free** is fine.
   - Click **Create new project** and wait a minute or two while it builds.
3. Create the tables. In the left sidebar open **SQL Editor**, then **New query**.
   Open [`supabase/setup.sql`](supabase/setup.sql) on GitHub, click the copy icon, paste everything into the editor and press **Run**.
   You should see "Success. No rows returned". (Running it a second time is harmless.)
   - Want to see what it made? Open **Table Editor**: you'll see `profiles` and `credit_events`, both empty for now.
4. Tell Supabase where your site lives, so email links come back to it. Open **Authentication**, then **URL Configuration**.
   - **Site URL**: `YOUR-SITE`
   - **Redirect URLs**: click **Add URL** and add `YOUR-SITE/**`
   - Save.
5. Copy your three Supabase settings. Click the **Connect** button at the top of the project (or open **Project Settings** then **API Keys** / **Data API**):
   - **Project URL**, looks like `https://abcdefgh.supabase.co`
   - **Publishable key**, starts with `sb_publishable_` (older projects call it the `anon` `public` key). This one is safe to be public.
   - **Secret key**, starts with `sb_secret_` (older projects call it `service_role`). Click **Reveal** to copy it. **Keep this one private.**

### Put them in Vercel

6. In Vercel open your project, then **Settings**, then **Environment Variables**. Add these three (tick Production, Preview and Development):

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | the Project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | the publishable (or anon) key |
   | `SUPABASE_SECRET_KEY` | the secret (or service_role) key |

7. Open **Deployments**, click the three dots on the newest one and choose **Redeploy**. Settings only apply after a redeploy.

### Try it

8. Open your site. You should now see **Log in** and **Sign up free** in the top right.
9. Create an account with your own email. Supabase sends a confirmation email: click the link, and you'll land back on the site with **3 free credits**.
10. Back in Supabase, open **Table Editor**, then `profiles`: your account is there with `credits = 3`. This is where you can also give someone credits by hand (double-click the number to edit it).

**Good to know:** Supabase's built-in email sender only sends a few emails an hour, which is fine for testing. Before you advertise the site, connect a proper email sender under **Authentication**, then **Emails**, then **SMTP Settings** ([Resend](https://resend.com) has a free tier and a Supabase guide). Tell me when you get there and I'll walk you through it.

---

## Part 2: Stripe (taking payments), about 20 minutes

**How it works:** when someone picks a plan, your server asks Stripe for a secure checkout page and sends the buyer there. Card details only ever touch Stripe. After they pay, Stripe sends a signed message (a "webhook") to `YOUR-SITE/api/stripe-webhook`. Your server checks the signature really came from Stripe and adds the credits. For the monthly plan, Stripe sends the same message every month when it charges the card, so credits top up automatically.

Start in **test mode**: everything works but no real money moves, and you pay with Stripe's test card.

1. Sign up at [stripe.com](https://stripe.com). You can skip the business details for now; test mode works straight away. Make sure the **Test mode** (or **Sandbox**) switch at the top is on.
2. **Secret key:** open **Developers**, then **API keys**. Reveal the **Secret key** (starts with `sk_test_`) and add it in Vercel as:

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | `sk_test_...` |

3. **Webhook:** open **Developers**, then **Webhooks** (sometimes called **Event destinations**), then **Add endpoint** / **Add destination**.
   - Endpoint URL: `YOUR-SITE/api/stripe-webhook`
   - Events to send: `checkout.session.completed`, `invoice.paid`, `customer.subscription.deleted`, `charge.refunded`
   - Save, then on the endpoint's page reveal the **Signing secret** (starts with `whsec_`) and add it in Vercel:

   | Name | Value |
   |---|---|
   | `STRIPE_WEBHOOK_SECRET` | `whsec_...` |

4. **Let subscribers cancel by themselves:** open **Settings**, then **Billing**, then **Customer portal**, and click **Save** / **Activate**. The defaults are fine. This powers the **Manage plan and billing** option in the account menu.
5. **Redeploy** in Vercel again.

### Try it

6. On your site, click **Get more**, pick **Starter** and click **Buy**.
7. On Stripe's page pay with the test card `4242 4242 4242 4242`, any future expiry date, any 3-digit CVC, any name and postcode.
8. You come back to the site and your credits go up by 10 within a few seconds.
9. Try **Creator** too: the credits arrive, and the account menu now says "Creator plan" with **Manage plan and billing**, where you can cancel.

If credits don't arrive: in Stripe open the webhook and look at the recent deliveries. A red failure shows the reason. The usual one is a mistyped `STRIPE_WEBHOOK_SECRET`, or forgetting to redeploy.

---

## Part 3: Taking real money

When test mode works end to end:

1. In Stripe, finish **Activate your account** (your details and the bank account to pay you).
2. Switch the **Test mode** toggle off and repeat Part 2 steps 2 to 4 in live mode. Live mode has its own `sk_live_...` key and its own webhook with a different `whsec_...` secret.
3. In Vercel replace `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` with the live values, and redeploy.
4. Buy the Starter pack once with your own card to check it, then refund yourself from the Stripe dashboard.

Before selling, add a short Terms, Privacy and Refund page (UK law expects these when selling digital credits). I can draft them when you're ready.

---

## The plans

Prices live in one place, the top of [`api/_lib.js`](api/_lib.js), in pence:

| Plan | Credits | Price | Per credit |
|---|---|---|---|
| Starter | 10 | £2.99 | 30p |
| Popular | 50 | £9.99 | 20p |
| Creator (monthly) | 150 a month | £14.99 / month | 10p |

New accounts get 3 free credits (set in `supabase/setup.sql`). One wallpaper or remix costs 1 credit, Pro quality costs 2.
If the AI fails, the wallpaper is cut off or the person cancels, the server gives the credits back automatically.
If you refund a payment in Stripe (fully or partly), the matching share of credits is taken back. Credits already spent stay spent: the balance never goes below zero.

## All the settings in one place

| Name | Where it comes from | Private? |
|---|---|---|
| `SUPABASE_URL` | Supabase, Connect / Data API | No |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase, API Keys | No |
| `SUPABASE_SECRET_KEY` | Supabase, API Keys | **Yes** |
| `STRIPE_SECRET_KEY` | Stripe, Developers, API keys | **Yes** |
| `STRIPE_WEBHOOK_SECRET` | Stripe, your webhook's page | **Yes** |
