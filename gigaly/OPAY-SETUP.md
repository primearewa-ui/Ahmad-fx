<!-- coderabbit-ai-generated:v1 -->

# Manual OPay deposits

1. For a new Supabase project, run `supabase/schema.sql` and then `supabase/update.sql`. For an existing project, make sure `update.sql` has already been applied. Run `supabase/opay.sql` in the Supabase SQL Editor.
2. Set the project's Vercel Root Directory to `gigaly` and configure the Supabase variables in `.env.example`. Keep `OPAY_ACCOUNT_NAME` and `OPAY_ACCOUNT_NUMBER` blank until ready to accept funds. Set both in Vercel to enable manual deposits. Leave `PAYSTACK_SECRET_KEY` unset for a Gigaly deployment that has never used Paystack and should offer only OPay. Existing Paystack installations can retain their configuration.
3. From **Wallet**, customers transfer to the configured OPay account and submit the amount and transaction reference. Ask them for the reference that appears in your OPay transaction details if their bank displays a different reference.
4. In **Admin → OPay deposits**, check the successful incoming transfer in OPay. Match the exact amount and reference and confirm the customer is the sender. Enter the reference from OPay to approve, or reject an invalid claim. Approval credits the wallet once and records the admin action.
5. Test with separate admin and customer accounts before inviting customers. Keep deposits disabled on the public site until the supplier is connected and deliveries work; mock mode does not deliver real products.
