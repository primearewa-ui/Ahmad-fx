<!-- coderabbit-ai-generated:v1 -->

# First live VTU.ng purchase

The sandbox remains available for testing. If you choose a first live purchase instead, use your own GIGASUB account and phone number. The code does not enable live mode or submit the purchase by itself.

1. In the [VTU.ng Developer dashboard](https://developer.vtu.ng/docs), confirm approved Tier 2 or Tier 3 identity verification, an active Agent Tier, and access to live bill payments. Create a live secret key with bill read and write access and transaction read access. Fund the VTU.ng supplier wallet separately from your GIGASUB wallet.
2. Apply [vtung.sql](supabase/vtung.sql) after the existing GIGASUB migrations. On an existing GIGASUB database, run only this new migration.
3. Set these variables on the Vercel GIGASUB deployment you intend to use for the live test. Use the correct database for that deployment and keep its public deposit methods disabled until the order succeeds.

| Variable | Value |
|---|---|
| `VTU_MODE` | `live` |
| `VTU_BASE_URL` | `https://api.vtu.ng/v1` |
| `VTU_SECRET_KEY` | Live secret from VTU.ng, beginning with `vtu_sk_live_` |
| `VTU_WEBHOOK_SECRET` | Signing secret for this live webhook |
| `VTU_LIVE_AUTHORIZED` | `true` to enable live requests for that deployment |
| `CRON_SECRET` | Keep the existing server secret if using the scheduled live transaction reconciliation |

4. Deploy this branch or merge it through the normal release process. Register a live VTU.ng webhook at the deployment's public HTTPS URL plus `/api/vtu-webhook`, using the same signing secret. Enable completed, failed, refunded, and cancelled events. Confirm that VTU.ng's test webhook gets a successful response before submitting an order.
5. Fund only your GIGASUB test customer account with the amount needed. Place one small airtime order to your own phone. Confirm actual delivery, that the order becomes **Successful**, and that the wallet is charged once. If it stays **Processing**, check the supplier transaction and webhook history. Do not submit the purchase again while it is pending. Test one data order after airtime succeeds.

Live VTU.ng fulfillment currently covers airtime and data. Other GIGASUB services may need their own supplier integrations. Enter credentials directly in Vercel; do not paste them into chat or commit them.
