# GIGASUB – data, airtime, bills, exam pins and recharge cards

Premium glass-style storefront (`public/`), small server (`api/`), database and logins (Supabase), payments (Paystack),
optional email receipts (Resend), and your data supplier. Hosted on Vercel. No build step.

## What is inside
**Customers:** login / sign up (tabs) / forgot password, wallet, card top-up and **personal bank account number** (Paystack),
data (100 MB up to 40 GB, with validity), airtime, WAEC/NECO/NABTEB/JAMB pins, electricity, cable TV, **recharge cards**
(print up to 40 airtime vouchers on one sheet), **4-digit PIN on every purchase**, **premium receipts** (image with GIGASUB stamp,
download/share/print, report a problem), bulk buy (50 numbers), price alerts, auto-buy, saved contacts, rewards (points, streak, levels,
missions, badges), referral bonus, **reseller account** (pay less), tools (planner, calculator, memo, insights), confirm dialogs for sensitive actions,
rich home page, Help/FAQ, theme and wallpaper remembered, installable on a phone.
**Mini phone** (16 apps) that runs the whole shop.
**Admin (tabs):** Overview, Users (search, credit, debit, suspend, reset PIN), Orders (search, CSV), Prices (edit prices, **supplier codes, add plans**),
Notices, Settings (Telegram support, developer contact, referral and points rewards, **reseller discount and fee**, pause services). Everything is logged in `admin_log`.
**Resellers/API:** keys and `/v1/...` endpoints, including bulk data.

```
public/      the website (index.html), prod.js (connects it to the server), service worker, logos/, icons, manifest
api/         state, purchase, topup, paystack-webhook, me, admin, key, v1, cron, config
lib/         order logic, PIN, rewards, email (mail.js), supplier adapter (vtu.js), Paystack check
supabase/    schema.sql (new project), update.sql (project you already set up)
ARCHITECTURE.md   how the code is organised (read this first if you edit the code)
```

## A. Brand new setup
1. Accounts: GitHub, Vercel, Supabase, Paystack (Resend is optional).
2. Supabase: New project. SQL Editor > New query > paste all of `supabase/schema.sql` > Run.
   Project Settings > API: copy **Project URL**, **anon key**, **service_role key** (master key, never share).
   Authentication > Providers > Email: **Confirm email** OFF while testing, ON before launch.
3. GitHub: new private repository, upload everything keeping the folders.
4. Vercel: Add New > Project > import it. Framework preset **Other**, build settings empty. Add the variables below, Deploy.
5. Sign up on your live site, then in Supabase SQL Editor: `update profiles set role='admin' where email='YOUR-EMAIL';` Log out and in. **Admin** appears.
6. Paystack: TEST secret key in Vercel. Webhook URL: `https://YOUR-SITE.vercel.app/api/paystack-webhook`. Test a top-up with a test card.
7. Supplier: section C.

## B. Already deployed an earlier version
1. Supabase > SQL Editor: run `supabase/update.sql` once (safe to run again).
2. Upload these files to GitHub over the old ones. Vercel redeploys by itself.
3. Make sure `CRON_SECRET` exists in Vercel. Balances and users are kept. Plans are re-sorted by price and 100 MB, 300 MB and 500 MB plans are added.

## Environment variables
| Name | Value |
|---|---|
| SUPABASE_URL, SUPABASE_ANON_KEY | from Supabase |
| SUPABASE_SERVICE_ROLE_KEY | secret, from Supabase |
| PAYSTACK_SECRET_KEY | `sk_test_...` first, `sk_live_...` to go live |
| PAYSTACK_DVA_BANK (optional) | bank for personal account numbers. Default `wema-bank`. Use `test-bank` in test mode |
| CRON_SECRET | any long random text (runs auto-buys daily at 7am Lagos time) |
| VTU_MODE | `mock` until your supplier is connected, then `live` |
| VTU_BASE_URL, VTU_API_KEY | from your supplier |
| RESEND_API_KEY, RECEIPT_FROM (optional) | email receipts. `RECEIPT_FROM` needs a domain you verified in Resend |

## C. Connect your data supplier
1. Pick a supplier with an API, fund their wallet, read their docs.
2. `lib/vtu.js`: change the paths and field names under "LIVE" (data, airtime, exam pins, electricity, TV, **recharge cards**) to match their docs.
   For recharge cards the supplier must return the PINs (the code reads `pins` as a list of `{pin, serial}`).
3. In the site: Admin > Prices > **Supplier codes**: type your supplier's plan ID for every plan. New plans: Admin > Prices > Add a plan.
4. Vercel: `VTU_MODE=live`, `VTU_BASE_URL`, `VTU_API_KEY`. Redeploy.
5. Test one small real order to your own number. Failed orders refund automatically.
While `VTU_MODE=mock` nothing is delivered and PINs/tokens/cards are random. Never sell in mock mode.

## Network logos
The site shows clean coloured badges for MTN, Airtel, Glo and 9mobile. To use the official logos, follow `public/logos/README.txt`.
The logos are trademarks of the networks. Use them only as their brand rules allow.

## Reseller prices
Admin > Settings: set the reseller discount (%) and one-time fee. A customer who upgrades pays that % less on data, exam pins and TV.
Set the discount to 0 to switch it off. Airtime and electricity are not discounted. Set the discount below your supplier margin.

## Bank-transfer funding
Paystack must enable **Dedicated Virtual Accounts** on your business account (ask Paystack). Until then, customers fund by card,
and "Get my account number" shows a friendly message. I could not test this against Paystack from here, so check the response on first use.
Paystack card and dedicated-account transfers are verified server-side; dedicated-account transfers can credit automatically when enabled.
Manual OPay deposits require the customer to submit the exact amount and transaction reference, then an admin must verify and approve them.
Customers can open **More > Install app** to install GIGASUB where their browser supports it; on iPhone, use Share > Add to Home Screen.

## Test before you launch (30 minutes)
- [ ] Sign up, create PIN, top up (card, and bank transfer if enabled), balance rises
- [ ] Buy a 100 MB plan, a 1 GB plan, airtime, a pin, TV. Open each receipt, download it, share it
- [ ] Recharge cards: buy 2, open Print cards, print preview
- [ ] Wrong PIN 3 times locks for 5 minutes
- [ ] Reseller upgrade lowers prices. Bulk buy. Price alert. Auto-buy. Daily claim
- [ ] Admin: credit, debit (with confirmation), suspend, reset PIN, add a plan, set supplier codes, post a notice, export CSV
- [ ] Logout asks "Log out?" before signing out

## Go-live checklist
- [ ] Terms page reviewed by a Nigerian lawyer. Prices and refund rules match what you really do
- [ ] **The wallet holds customers' money.** Check with a lawyer what registration or approvals you need, and what Paystack and your supplier require from your business
- [ ] Email confirmation ON in Supabase. Site URL set to your domain
- [ ] Paystack live key, one real top-up, one real order of every service tested
- [ ] Only you are admin. The service_role key exists only in Vercel
- [ ] Custom domain added (Vercel > Settings > Domains)

## Plans and cost
- Vercel Hobby (free) is for personal, non-commercial use. A business taking money should use Vercel Pro.
- Supabase free projects pause after a week of no activity. Use the paid plan for a real business and enable backups.
- Your supplier balance is real money. Start small and watch it daily.

## Safety
Balances, points and PINs change only in server code. The PIN is a salted scrypt hash and locks after 3 wrong tries. Prices come from the
database at order time and plans are matched by name. Top-ups are credited only after the server asks Paystack, once per payment.
API keys are stored as hashes. CSV cells are protected from formula tricks. Email receipts never include recharge-card PINs.

## Not built yet
Bulk SMS (needs an SMS provider), airtime-to-cash (high fraud risk), betting wallet funding, SME/Gifting/Direct data types, manual-funding approvals,
profit reports (needs your cost per plan), two-factor login for admin, supplier "pending" status polling.
