<!-- coderabbit-ai-generated:v1 -->

# VTU.ng sandbox setup

1. Use a Vercel test deployment rooted at `gigaly` with a separate Supabase testing project and test wallet balances. Keep payment collection disabled there. Apply the existing Supabase setup SQL if needed, then run `supabase/vtung.sql`.
2. In VTU.ng's Developer dashboard, create a **sandbox secret key** and configure a webhook at the test deployment's `/api/vtu-webhook`. Select the completed, failed, refunded, and cancelled transaction events. Check that your account can access the sandbox bill catalogue and submit bill payments. Use VTU.ng's webhook test to check that Vercel accepts a signed delivery. The portal documents Tier 2 KYC for sandbox keys and additional requirements for live access.
3. Set the test deployment's server variables: `VTU_MODE=sandbox`, `VTU_BASE_URL=https://sandbox.vtu.ng/v1`, `VTU_SECRET_KEY` (the test secret), and `VTU_WEBHOOK_SECRET` (the webhook signing secret). Redeploy. Keep both secrets in Vercel, and keep the production deployment's current configuration.
4. With a funded test wallet, run the following separately for **MTN data** (choose an offered bundle) and **MTN airtime**. Check the wallet ledger and Activity after each test.

| Phone | Expected |
|---|---|
| 09012341234 | Initially Processing, then Successful after the webhook; one debit and a receipt |
| 09012340000 | Initially Processing, then Failed after the webhook; one debit and one matching refund |
| 09012349999 | Remains Processing; repeating the same purchase must not debit again |

Sandbox transactions cannot be queried afterwards; check the purchase response and webhook deliveries. Use the transaction reference or original UUID when investigating unknown outcomes. Never submit a second payment with a new UUID to recover an unresolved order. The built-in daily cron can reconcile live pending transactions; the sandbox uses webhooks. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:59befe9dce4a61a5aa29a33abba97e5fb89f8083dad55a753140a121c5a830c4 -->

VTU.ng supplies the base prices; the existing reseller discount still applies. The daily task also checks price alerts. Set `CRON_SECRET` in Vercel if you want scheduled reconciliation, price alerts, and repeat buys.

<!-- /coderabbit-ai-generated:v1 --> Exam pins, electricity, cable TV, and recharge cards are outside this VTU.ng integration.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d19c65b3d360dad2d781a76f5d9012045cff15ad3b002f0d28669072922dca95 -->

For a sandbox deployment, leave `VTU_LIVE_AUTHORIZED` unset. If the project owner explicitly chooses to proceed with a real purchase, follow the [live setup guide](VTUNG-LIVE.md).

<!-- /coderabbit-ai-generated:v1 -->
