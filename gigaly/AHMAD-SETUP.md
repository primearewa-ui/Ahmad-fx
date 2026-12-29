<!-- coderabbit-ai-generated:v1 -->

# Buy with Ahmad: sandbox pilot

Ahmad interprets data or airtime requests with the Relay model `gpt-6-luna`. The customer chooses a current supplier bundle and reviews the details on Gigaly's regular screen before using the PIN. It cannot buy, debit, schedule orders, or change prices by itself. Gigaly checks the supplier result through its existing purchase flow.

Use a Vercel Preview connected to a **separate Supabase test project**. Sandbox orders still change the balance in the connected database. Production activation is outside this pilot.

1. Apply Gigaly's existing migrations to the test project, then run `supabase/ahmad.sql`. It creates a private request counter and a service-only reservation function. Limits are 10 requests per user and 100 total per UTC day. Failed Relay calls also count.
2. In Relay, create a separate API key limited to `gpt-6-luna`, with a low spending limit. Confirm the key can use the model and that your bonus applies. Enter the key only in Vercel as `RELAY_API_KEY`; never send it in chat.
3. Set Preview variables `AHMAD_ENABLED=sandbox` and `VTU_MODE=sandbox`, configure the VTU.ng sandbox variables, and redeploy. The pilot is available to a Gigaly admin account only.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:440d07c15daaea80a83b6072bb0c60eb3f39d54c8e1437ee08c399d6bbbb64a1 -->

4. Open the Preview, sign in as the admin, and tap **Buy with Agent**. Try “Buy 2GB MTN for 09012341234”. Pick a matching plan and review the recipient and price. Enter the PIN only on Gigaly's PIN screen.

<!-- /coderabbit-ai-generated:v1 -->
5. Test airtime separately. Check Activity for Processing, Successful or Failed; do not repeat an order while it is processing. If Relay is unavailable, use the ordinary purchase screens.

Only a limited vocabulary of request words is sent to Relay; phone numbers, numeric amounts, PIN digits and arbitrary text are excluded. Do not enter secrets in the request box. The model cannot confirm the customer's identity or payment. An AI interpretation can be wrong; always review the final order.

The model, bonus eligibility and real provider responses require a test with your own key. The request limits restrict request count, not exact spending: also set a limit on the Relay key. Disabling Ahmad means clearing `AHMAD_ENABLED` and redeploying.
