<!-- coderabbit-ai-generated:v1 -->

# Buy with Ahmad: sandbox pilot

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:717bbf03d0b0ff6cbed4a51265d6f56e3464e659e4f38ca77422ca19facf83a5 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c28d26b4f2da8e06e92172f79b408168b600f2c56037cde39ee697892d62de1b -->

Ahmad prepares clear requests such as “2GB MTN” and “₦500 airtime Airtel” directly, even if Relay is unavailable. Ambiguous wording can use the Relay model `gpt-6-luna`. The customer chooses a current supplier bundle and reviews the details on Gigaly's regular screen before using the PIN. Gigaly checks the supplier result through its existing purchase flow.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:728e362efa06fbf002ece5a70b32426074ad265a5a12e442b87aca1e0e2fa20d -->

If **Ask Ahmad** stops replying, try again after a short pause for a busy service or check the Relay dashboard for a key, model or balance error. Gigaly has no daily AI cap. Relay's own usage and spending limits can still apply. If a problem repeats, look for **Ahmad request failed** in Vercel logs. Its code and upstream status identify the failure category without logging messages or secrets.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Use a Vercel Preview connected to a **separate Supabase test project**. Sandbox orders still change the balance in the connected database. Production activation is outside this pilot.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c4a6866bf5816727ea8fe39c6557da7355de3910c71fa2edd99258334fbe272e -->

1. Apply Gigaly's required migrations to the test project. Ahmad no longer uses the old daily request counter; no Ahmad migration is required.
2. In Relay, create a separate API key limited to `gpt-6-luna`, with a low spending limit. Confirm the key can use the model and that your bonus applies. Enter the key only in Vercel as `RELAY_API_KEY`; never send it in chat.
3. Set Preview variables `AHMAD_ENABLED=sandbox` and `VTU_MODE=sandbox`, configure the VTU.ng sandbox variables, and redeploy. The pilot is available to a Gigaly admin account only.
<!-- coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c24a44ce54d3b935d8a16b18015ad1dd71718b6a9e107b76f2e38de04b5a1909 -->

1. In the target Vercel environment, set `AHMAD_CHAT_ENABLED=true` and add the server-only `RELAY_API_KEY`. Redeploy, sign in with a regular account, and open **Ask Ahmad** from Home.
2. Ask “How do I buy data?” and follow **Buy data** to the purchase page. Try a general question and a follow-up, then confirm **New chat** clears the conversation. To pause customer access, remove `AHMAD_CHAT_ENABLED` and redeploy.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fc5a99ead9025f0ba72dffc6f43fd175495658243411d4a16459bbb9985b4e28 -->

Gigaly answers common navigation questions directly with buttons for Data, Airtime, Wallet and Activity. For general questions, recent messages go to Relay so it can answer follow-ups. Gigaly keeps the visible conversation in the page session and excludes recognizable secrets and contact numbers from the request where possible. Avoid entering private information. Chat has no access to wallets, account details, live prices or order tools.

<!-- /coderabbit-ai-generated:v1 -->

This switch does not enable the sandbox purchase pilot for customers, change supplier mode, or activate payment collection.

## Check the installed app

Open the updated Gigaly site while online, install from the browser, then launch the app from the home screen. The app icon and opening screen use the same Gigaly brand as the website. If an existing shortcut keeps the old icon after opening the updated site, remove that shortcut and install again. The four network images are loaded from the site and cached after the app has been opened online. Buying and chat still need a connection.

<!-- /coderabbit-ai-generated:v1 -->
