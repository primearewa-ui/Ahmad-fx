# Architecture notes (for people and AI agents editing this repo)

## Shape
- `public/index.html` is one file: CSS + HTML shell + one big inline `<script>`. `public/prod.js` runs after it and connects it to the server.
- No build step, no framework. Vercel serves `public/` and runs `api/*.js` as serverless functions (ESM). Do not add more than 12 files to `api/` (Vercel Hobby limit).
- `lib/` holds shared server code. All money moves through Postgres functions in `supabase/` (`debit_wallet`, `credit_wallet`, `redeem_points`, `add_points`). Never update `profiles.balance` directly.

## Front-end conventions (index.html)
- Global state: `S` (data: user, users, orders, funds, plans, cfg, notices) and `V` (UI state). `me()` is the current user's entry in `S.users`.
- Pages are `PAGES[name]()` returning HTML strings, routed by `location.hash`. Phone apps are `SCR[name](ctx)` and are mounted in a page (`MT`) or in the phone (`drawPhone`).
- Rendering = rebuild HTML strings, then `setH` (a patched `innerHTML` setter) skips the write when the HTML is unchanged. Keep markup deterministic.
- **Later function declarations override earlier ones** (`render`, `drawPhone`, `pinDone`, `redo`, `syncPlans`...). The file contains older versions above; the last declaration wins. Const arrows cannot be overridden: wrap them (`const x1=PAGES.x;PAGES.x=()=>...`).
- All clicks go through `data-act="name"` attributes. Handlers live in the big click listener. A capture-phase listener registered first handles the **confirm dialog gate** (`CONF` map, `cfok`/`cfx`). `prod.js` registers its own capture listener later, so confirm runs first.
- Element ids matter: the buy form uses `#phone`; the mini phone container is `#gphone` (they must never share an id). Inside the phone, form ids get a `p` prefix through the global `PX`.
- Dates use Lagos time (UTC+1) through `today()` and `wk()`.

## prod.js (server adapter)
- `H` is a map of actions that go to the server instead of the demo handlers. It overrides `window.pinDone`, `pkey`, `claim`, `redeem`, `mission`, `syncPlans`.
- `load()` calls `/api/state` and replaces `S`. The server already applies reseller prices to `plans`.
- Purchases send the plan **name** (not the list index). Keep it that way: list order can change when prices change.

## Server conventions
- `lib/orders.js` `placeOrder(user, input, opts)` validates, applies tier price, debits, calls `lib/vtu.js`, refunds on failure, awards points, sends the receipt email.
- `api/purchase.js` and `api/me.js` check the PIN (`lib/pin.js`) before `placeOrder`. `api/v1.js` (reseller API) uses API-key auth instead.
- To add a service: add a branch in `placeOrder`, an entry in `lib/vtu.js` (mock + live), a page and a form in `index.html`, and a case in `prod.js`'s `pinDone` flow if it needs a PIN.
- To add a phone app: add it to `PG` (grid) or `PA` (dock) and add `SCR.<id>`.

## Testing
No test framework. We tested with Playwright against (1) the page opened from disk and (2) a tiny fake server that answers `/api/*` and stubs Supabase auth.
Always run a sweep that opens every `PAGES` route and every phone app and checks for page errors.

## Known limits
Plan-type options (SME/Gifting) are not modelled. Bank-transfer funding is untested against Paystack. Supplier mapping in `lib/vtu.js` is a template.
