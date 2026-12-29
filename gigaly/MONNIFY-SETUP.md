<!-- coderabbit-ai-generated:v1 -->

# Monnify sandbox checkout

Use a separate Supabase test project with Gigaly’s existing schema and migrations, and a Vercel test deployment connected only to that project. Sandbox payments increase the wallet balance in that database. Never carry test balances into a live system.

1. Run `supabase/monnify.sql` in the test project SQL Editor. It adds a private top-up table and the service-only settlement function. It reuses the existing wallet ledger.
2. Set these server variables for the test deployment only: `MONNIFY_API_KEY` (starts with MK_TEST_), `MONNIFY_SECRET_KEY`, `MONNIFY_CONTRACT_CODE`, `MONNIFY_BASE_URL=https://sandbox.monnify.com`. Keep `VTU_MODE=sandbox`. Redeploy. Live checkout is disabled.
3. In Monnify Sandbox, set the transaction completion notification URL to your public HTTPS deployment origin followed by `/api/webhooks/monnify`. Use the collection event SUCCESSFUL_TRANSACTION. No secrets in the URL. The endpoint must accept POST from Monnify without a Vercel sign-in challenge.
4. Note your test balance. In Wallet, enter 2000 under Monnify and open checkout. Use Monnify’s sandbox payment simulator or a test card. Never transfer real money. Check the webhook delivery for HTTP 200 and Wallet for SUCCESSFUL and a credit receipt. If pending, tap **Check payment status** on that entry. This queries the same payment. The latest 30 entries are shown.
5. Repeat verification using the same return URL (`/?monnify=GM-...` on your test site) or redeliver the same notification. Do not start another checkout. The balance should have increased by exactly ₦2,000 in total. In the test SQL Editor, substitute the receipt’s full Gigaly reference:

```sql
select t.payment_ref, t.status, t.amount, t.credited_at,
       count(f.id) as credits, sum(f.amount) as credited
from public.monnify_topups t
left join public.funds f on f.reference = t.payment_ref and f.user_id = t.user_id
where t.payment_ref = 'GM-REPLACE_ME'
group by t.payment_ref;
```

Expect SUCCESSFUL, a credit time, one credit and the original amount. A 200 response alone does not prove payment. Monitor verification failures and retry pending payments from Wallet. If Monnify reports REVERSED after credit, reconcile manually: Gigaly flags the reversal and retains the original receipt without automatically debiting the customer.

The sandbox allows an absent signature. Supplied signatures must match the raw body. Only an authenticated Monnify query can authorize credit. Production would require mandatory signatures and separate authorization before implementation.
