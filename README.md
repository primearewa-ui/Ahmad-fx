<!-- coderabbit-ai-generated:v1 -->

# Socio v17

Socio is a static JavaScript social app with Supabase for authentication, Postgres, storage, and realtime updates. Vercel serves the frontend and the Node.js functions used by bots, AI, and push notifications.

## Deploy on Vercel

1. Prepare a Supabase project. If you already have a Socio database, use a separate test project for the first deploy. For a fresh database, obtain the original SQL files and their installation order before enabling signup. The archive did not include any migrations. See [Database setup](#database-setup).
2. In the [Vercel dashboard](https://vercel.com/new), import `primearewa-ui/Ahmad-fx`. Keep the root directory at the repository root. Use the **Other** preset. [vercel.json](vercel.json) sets `npm run build` and publishes `public`. It also routes `/admin` and app links such as `/messages` to the correct pages and keeps API requests separate. [Vercel deployment guide](https://vercel.com/docs/getting-started-with-vercel/import).
3. Add the required variables below in **Settings → Environment Variables**. Apply them to Production and, if you need previews, use a test Supabase project for Preview. Deploy or redeploy after changing variables. [Vercel environment variables](https://vercel.com/docs/environment-variables).
4. In Supabase **Authentication → URL Configuration**, set the Site URL to your production site. Add the exact redirect URLs for any local or preview sites you use. Check signup, email confirmation, sign-in, password reset, and direct links on the deployed site. Enable individual OAuth providers in Supabase only if you configure their credentials. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

### Environment variables

Use [.env.example](.env.example) as a template. Find the Supabase URL and publishable key in **Connect**, and privileged keys in **Settings → API Keys**. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys).

| Feature | Variables |
| --- | --- |
| Required to build and connect | `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable or legacy anon key) |
| Bots, push, and account cleanup | `SUPABASE_SECRET_KEY` (preferred) or `SUPABASE_SERVICE_ROLE_KEY` (legacy) |
| Shared Gemini AI | `AI_API_KEY` or `GEMINI_API_KEY`; optional `AI_MODEL` and comma-separated `AI_MODEL_FALLBACK`. Users can supply their own key for a built-in provider instead. |
| Custom AI | `AI_CUSTOM_ENDPOINTS`: comma-separated, exact HTTPS API URLs approved by the operator. Leave empty to disable custom endpoints. |
| Bot keys, background replies, link downloads | `BOT_SECRET_KEY` is recommended for encrypting stored AI keys. Keep it stable; changing the effective key makes existing bot keys unreadable. `BOT_WEBHOOK_SECRET` is for optional Supabase insert webhooks to `/api/bot` with the `x-socio-secret` header. `BOT_DOWNLOAD_HOSTS` is a comma-separated list of exact HTTPS hostnames allowed for link downloads, in addition to each bot's own domain list. Saved file links do not need it. |
| Incoming call notifications | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:admin@example.com`). Generate a key pair once with `npx web-push generate-vapid-keys`. |
| Relay for calls across restrictive networks | `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` |
| Optional account cleanup schedule | `CRON_SECRET`; see [Account cleanup](#account-cleanup) |

The Supabase URL and publishable key, VAPID public key, and TURN values are sent to the browser in `/env.js`. Leave TURN off until you have credentials intended for browser use. Enter privileged keys and other secrets in Vercel's dashboard or your local `.env`; keep them out of Git and out of the browser configuration.

### Database setup

The source references `supabase-profiles.sql`, `supabase-complete.sql`, `supabase-v11-upgrade.sql`, and `supabase-v13.sql` through `supabase-v17.sql`. None were included. Connecting an empty project can load the frontend and reach Supabase Auth, but it does not create the tables, SQL functions, access policies, storage buckets, or realtime configuration the app expects.

Recover the original migrations or a trusted schema export from a working Socio project. Confirm the migration order and test it against a fresh database. In particular, verify that Row Level Security and storage policies protect DMs, private profiles, bot secrets, and verification documents. An admin screen in the browser is not a substitute for database permissions.

### Account cleanup

Vercel exposes `GET /api/purge-deletions` only to callers with `Authorization: Bearer <CRON_SECRET>`. No schedule is enabled by default. After verifying account deletion and failure handling on test accounts, add a `crons` entry for `/api/purge-deletions` to `vercel.json` and redeploy production. Vercel Hobby allows daily runs (e.g. `0 3 * * *` UTC); to keep the original Netlify hourly cadence (`0 * * * *`), use a Vercel plan that permits hourly jobs. The database still determines which accounts are due for deletion. [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Securing cron jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs).

## Feature review and next edits

| In the source | What to verify or edit next |
| --- | --- |
| Sign-in, profiles, feeds, posts, stories, reels and follows | Restore the schema first, then check signup-to-profile creation, uploads, visibility and deletion with two test users. |
| Direct and group messages, calls, live streams and notifications | Check message access across accounts, realtime delivery, calls on different networks, and push with the app closed. |
| Bots, mini apps, stores and AI | Check bot ownership and order access, verify mini app isolation, and add durable rate limits and spend controls before offering shared AI or public push. |
| Admin tools, bans, verification and account deletion | Verify admin-only SQL functions, private document access, and deletion retries before running cleanup on real accounts. |

## Local development

Use a [Node.js version supported by Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), such as Node.js 24.

```sh
npm ci
cp .env.example .env
# Fill in the public Supabase settings in .env.
npm start
```

Open `http://localhost:3000`. `npm run build` generates the public `env.js` used by the hosted site. Run `npm test` for the Vercel API and provider configuration checks. The tests use synthetic data and do not call live services.
