<!-- coderabbit-ai-generated:v1 -->

# Buy with Ahmad: sandbox pilot

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:717bbf03d0b0ff6cbed4a51265d6f56e3464e659e4f38ca77422ca19facf83a5 -->

Ahmad prepares clear requests such as “2GB MTN” and “₦500 airtime Airtel” directly, even if Relay is unavailable or the daily AI limit is reached. Ambiguous wording can use the Relay model `gpt-6-luna`. The customer chooses a current supplier bundle and reviews the details on Gigaly's regular screen before using the PIN. Gigaly checks the supplier result through its existing purchase flow.

If **Ask Ahmad** stops replying, try again after a short pause for a busy service or check the Relay dashboard for a key, model or balance error. Gigaly applies a shared daily AI limit (10 requests per account and 100 overall) that resets at midnight UTC. If a problem repeats, look for **Ahmad request failed** in Vercel logs. Its code and upstream status identify the failure category without logging messages or secrets.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6d3c4e6dfa3f7413f39659150df663ca7459adb9141e393ea010d76e915bb32b -->

The model, bonus eligibility and real provider responses require testing with your own key. Keep a spending limit on the Relay key.

## Ask Ahmad

General chat is separate from purchases. The sandbox admin can test it with the existing key and sandbox settings. To enable it for signed-in customers:

1. Make sure the target Supabase project has run `supabase/ahmad.sql`. There is no additional migration if it is already applied.
2. In the target Vercel environment, set `AHMAD_CHAT_ENABLED=true` and add the server-only `RELAY_API_KEY`. Redeploy, sign in with a regular account, and open **Ask Ahmad** from Home.
3. Ask a general question and then a follow-up. Confirm the answer displays and that **New chat** clears it. To pause customer access, remove `AHMAD_CHAT_ENABLED` and redeploy.

Chat uses the same limits as the purchase pilot: 10 requests per user and 100 total per UTC day. Recent messages go to Relay so it can answer follow-ups. Gigaly keeps the visible conversation in the page session and excludes recognizable secrets and contact numbers from the request where possible. Avoid entering private information. Chat has no access to wallets, account details, live prices or order tools.

This switch does not enable the sandbox purchase pilot for customers, change supplier mode, or activate payment collection.

## Check the installed app

Open the updated Gigaly site while online, install from the browser, then launch the app from the home screen. The app icon and opening screen use the same Gigaly brand as the website. If an existing shortcut keeps the old icon after opening the updated site, remove that shortcut and install again. The four network images are loaded from the site and cached after the app has been opened online. Buying and chat still need a connection.

<!-- /coderabbit-ai-generated:v1 -->
