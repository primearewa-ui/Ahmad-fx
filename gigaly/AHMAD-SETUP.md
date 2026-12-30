<!-- coderabbit-ai-generated:v1 -->

# Buy with Ahmad: sandbox pilot

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:717bbf03d0b0ff6cbed4a51265d6f56e3464e659e4f38ca77422ca19facf83a5 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c28d26b4f2da8e06e92172f79b408168b600f2c56037cde39ee697892d62de1b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2ae5f012ec2ac5134821429c6b53a1a395d132d9fc9a2f1f42a1133c0f3a2e1d -->

Ahmad prepares clear requests such as “2GB MTN” and “₦500 airtime Airtel” locally. Ambiguous wording uses Gemini when configured, or Relay if Gemini is not configured. The customer chooses a current supplier bundle and reviews the details on GIGASUB's regular screen before using the PIN.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:728e362efa06fbf002ece5a70b32426074ad265a5a12e442b87aca1e0e2fa20d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:75f62844fd902ca6cbf213e2436f232d6c6ea073fc2380c96ef24503f01271c1 -->

If Ask Ahmad stops replying, check the configured provider's key, model access and quota. GIGASUB has no daily AI cap; Gemini and Relay may impose their own limits. In Vercel logs, **Ahmad request failed** shows the error category and upstream status without the request or credentials.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Use a Vercel Preview connected to a **separate Supabase test project**. Sandbox orders still change the balance in the connected database. Production activation is outside this pilot.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c4a6866bf5816727ea8fe39c6557da7355de3910c71fa2edd99258334fbe272e -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:27b77d1bd221c5e00e5ae8e9d5f837c3901802e915154adbb52b3def94ce2247 -->

1. Apply GIGASUB's existing migrations to the isolated test project. No new Ahmad migration is required.
2. In Vercel, add `GEMINI_API_KEY` privately to the environment. Gemini 3.5 Flash-Lite takes precedence when present. If absent, the existing Relay key is used. Failed Gemini requests do not automatically switch providers.
3. Set `AHMAD_ENABLED=sandbox` and `VTU_MODE=sandbox`, configure the VTU.ng sandbox variables, and redeploy. The purchase pilot is for the admin only.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:440d07c15daaea80a83b6072bb0c60eb3f39d54c8e1437ee08c399d6bbbb64a1 -->

4. Open the Preview, sign in as the admin, and tap **Buy with Agent**. Try “Buy 2GB MTN for 09012341234”. Pick a matching plan and review the recipient and price. Enter the PIN only on GIGASUB's PIN screen.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:12b5ae7421e202a0b929b0874c6ab7f9793f9401ecafd9d2f14b9da4662ea22e -->

5. Test airtime separately. Check Activity for Processing, Successful or Failed; do not repeat an order while it is processing. Use the ordinary purchase screens when Ahmad cannot help.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3addc3d3aef91ceffe6758b1764a7972f830e80b0dbf5a9ab5321e733fd10046 -->

Only a limited vocabulary of request words is sent to the AI for ambiguous purchase requests; phone numbers, numeric amounts, PIN digits and arbitrary text are excluded. Never enter secrets in the request box. The model cannot confirm the customer's identity or payment. Review the final order.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6d3c4e6dfa3f7413f39659150df663ca7459adb9141e393ea010d76e915bb32b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2bf185f11757ff30a8a737d9bc132c46c04cbe8beee66130baf19fcde74d2100 -->

Confirm Gemini model access and the applicable usage limits in Google AI Studio. Gemini's free tier may use content to improve Google's products; do not enter private information.

<!-- /coderabbit-ai-generated:v1 -->

## Ask Ahmad

General chat is separate from purchases. The sandbox admin can test it with the existing key and sandbox settings. To enable it for signed-in customers:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c24a44ce54d3b935d8a16b18015ad1dd71718b6a9e107b76f2e38de04b5a1909 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5d9ec9a21d5352e1df7aba082067861a3244cfae67608d5081c5767cfe04c441 -->

1. In the target Vercel environment, set `AHMAD_CHAT_ENABLED=true` and add the server-only `GEMINI_API_KEY`. Redeploy, sign in with a regular account, and open **Ask Ahmad** from Home. Existing `RELAY_API_KEY` is used only if no Gemini key is configured.
2. Ask “How do I buy data?” and follow **Buy data** to the purchase page. Try a general question and a follow-up, then confirm **New chat** clears the conversation. To pause customer access, remove `AHMAD_CHAT_ENABLED` and redeploy.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fc5a99ead9025f0ba72dffc6f43fd175495658243411d4a16459bbb9985b4e28 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2d8aab2c1e2c3cd3fab5d1727994c4213128c2a62f1e8b540c533d4052ce3b4d -->

GIGASUB answers common navigation questions directly with buttons for Data, Airtime, Wallet and Activity. For general questions, recent messages go to Gemini when configured, or Relay if no Gemini key is configured. GIGASUB keeps the visible conversation in the page session and excludes recognizable secrets and contact numbers from the request where possible. Avoid entering private information. Chat has no access to wallets, account details, live prices or order tools.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

This switch does not enable the sandbox purchase pilot for customers, change supplier mode, or activate payment collection.

## Check the installed app

Open the updated GIGASUB site while online, install from the browser, then launch the app from the home screen. The app icon and opening screen use the same GIGASUB brand as the website. If an existing shortcut keeps the old icon after opening the updated site, remove that shortcut and install again. The four network images are loaded from the site and cached after the app has been opened online. Buying and chat still need a connection.

<!-- /coderabbit-ai-generated:v1 -->
