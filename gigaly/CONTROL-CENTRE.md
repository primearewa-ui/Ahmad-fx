<!-- coderabbit-ai-generated:v1 -->

# GigaSub: Control Center and Help Centre

## Project layout and runtime

- `gigaly/public/index.html` supplies the shared storefront, hash router, glass design tokens, customer pages and admin frame. `prod.js` initializes Supabase, binds the existing server actions and loads the support and Control Center modules on demand. `support.js` handles the customer and staff chat interfaces; `care.js` handles the Refund Centre.
- `gigaly/public/help-centre.*` is a public, static Help Centre. Vercel serves its shell at `/docs` and `/docs/<article>`. Search runs on the local article catalogue. Article feedback stays in the browser. The help page loads no storefront, Auth or admin scripts.
- `gigaly/api/` contains Vercel handlers. `lib/` holds the shared integrations and validation. `supabase/` holds the base schema and feature SQL. Other directories at the repository root belong to the other application and are outside this release.

## API and data model

| Area | API and data |
|---|---|
| Identity and state | `/api/config` supplies client configuration. Supabase Auth accounts map one-to-one to `profiles`. `/api/state` returns the signed-in user's recent account data. Google and email auth are initialized in `prod.js`. |
| Admin | `POST /api/admin` authorizes the profile on the server and routes Control Center actions. Lists query the existing tables in 25-record pages and do not use the storefront's account snapshot. `lib/admin-guides.js` is only bundled on the server. |
| Wallet and payments | `profiles.balance` and `funds.user_id` hold the balance and ledger. `/api/topup`, `/api/paystack-webhook`, `/api/webhooks/korapay` and `/api/opay` use the existing payment paths. Keep `korapay_topups` and `opay_deposits` linked to their owner and original reference. Never treat a browser redirect as payment confirmation. |
| Purchases | `/api/purchase`, account actions in `/api/me`, and reseller `/v1/*` use order and supplier libraries. `orders.user_id` points to the customer. The VTU.ng workflow reserves the wallet and an idempotent order before submission. Reconciliation checks the same supplier request and settles the order atomically. Do not resubmit uncertain orders. |
| Pricing and analytics | Legacy `plans` and `vtu_data_plans` provide retail prices and supplier codes. `vtu_catalogue_sync` records each network's last successful sync. The existing VTU profit RPC separates revenue, actual costs and estimates. The new overview uses database totals and reports gross deposits and recorded wallet refunds separately. |
| Refunds and support | `refund_cases` and `refund_events` hold case history. `support_threads`, `support_messages` and `support_agents` hold conversations, assignment and agent access. `/api/me` dispatches refund and support operations. Agent read and write scopes stay in the existing support SQL and API. |
| Wallet adjustments | `owner_adjust_wallet` uses the existing `funds`, `profiles` and `admin_log` rows. A unique ledger reference deduplicates a request. The amount, reason and acting admin are stored together in the same database transaction. The server only calls this function for the configured active admin. |

## Environment and permissions

- Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Configure Google on the existing Supabase provider. Preserve the production callback allowlist.
- Manual adjustments: set `GIGASUB_OWNER_ID` to the UUID of the existing active admin who should have this permission. Leaving it blank disables manual adjustments; existing gateway credits and refund workflows retain their existing permissions. Review the owner account before activating the setting.
- Payments: retain your existing `KORAPAY_SECRET_KEY`, `GIGALY_SITE_URL`, `PAYSTACK_SECRET_KEY`, `PAYSTACK_DVA_BANK`, `OPAY_ACCOUNT_NAME`, and `OPAY_ACCOUNT_NUMBER` as applicable.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2853f39e17246262bb746f70d8ceba7a46353760761b1fd4fd49455f82cd39b0 -->

- Supplier and jobs: `VTU_MODE`, `VTU_BASE_URL`, `VTU_SECRET_KEY`, `VTU_WEBHOOK_SECRET`, `VTU_LIVE_AUTHORIZED`, legacy `VTU_API_KEY`, and `CRON_SECRET`. The on-demand [VTU.ng wallet check](https://developer.vtu.ng/reference) requires wallet read access and shares the existing request budget. Set optional `VTU_LOW_BALANCE_NGN` for a warning during live balance checks. No background balance alerts run. Use the supplier setup guides for the deployed mode.

<!-- /coderabbit-ai-generated:v1 -->
- Push and receipts: `PUSH_PUBLIC_KEY`, `PUSH_PRIVATE_KEY`, `PUSH_SUBJECT`, `RESEND_API_KEY`, `RECEIPT_FROM`. Optional Ahmad settings remain in `.env.example`.
- Only the server sees private keys and service role credentials. Keep user roles in server-verified profiles. Do not grant customer roles access to the Control Center functions or private guides.

## Development and staged release

1. From `gigaly/`, use Node 20.9+ with `npm ci`, then run `node --test`. Automated tests use synthetic providers and local PostgreSQL via PGlite.
2. Run `node scripts/control-preview.mjs` and open `http://localhost:4181/#admin` or `http://localhost:4181/docs`. The preview includes synthetic accounts and is read-only for financial and admin mutations. It does not use production credentials.
3. On an isolated Supabase project with the existing GigaSub migrations, apply `supabase/owner-control.sql` and then the revised `supabase/support-agent-locking.sql`. The second changes the welcome message for new conversations only. Existing chats do not need to be migrated. `supabase/support-agents.sql` has the same copy for fresh setups.
4. Configure the owner UUID in the matching Vercel environment. Confirm Google sign-in, permission boundaries, payment callbacks, supplier lookup and chat with authorized test accounts and test providers before release. Review refund policy copy if business rules change.
5. After approval, apply the reviewed SQL before deploying the matching Vercel commit. Preserve records and save the previous deployment and database recovery point. For rollback, coordinate code and database policy: deploying a version with the original unaudited admin credit/debit endpoints would restore those legacy permissions. Keep those actions disabled or restrict access before rolling back. Do not delete ledger or audit records.
