<!-- coderabbit-ai-generated:v1 -->

# VTU.ng data catalogue and pricing

Apply `supabase/vtung-catalogue.sql` after `supabase/vtung.sql` in the intended Supabase project before deploying this version. The migration adds catalogue and accounting records; it does not delete existing users, wallets or order history. Use a separate sandbox database and test wallet for sandbox checks.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bd96b0ff7430c6e3d77e67e8a8ef72bfbecfecc7d9d141cd1c1bc4cd6069d75d -->

In the GIGASUB admin panel, open **Data pricing & profit** and choose **Sync Supplier Plans**. The page reports counts of imported, new, changed and unavailable plans or a failure for each network, along with the last successful sync. The scheduled `/api/cron` refreshes the catalogue daily when `CRON_SECRET` is configured. Failed or invalid network responses retain the last stored catalogue. Empty successful responses mark old entries unavailable without deleting them. Sandbox and live catalogues are stored separately. Sandbox requests share a 10-per-minute budget; bulk purchases may need to be retried after a minute when that budget is exhausted.

<!-- /coderabbit-ai-generated:v1 -->

For each plan, set a fixed or percentage markup, or enter a manual selling price. Set the enabled state and optional labels there. Supplier codes remain unchanged. The existing reseller discount still applies. Data bundle prices shown to customers come from the saved catalogue; immediately before an order, the server checks that the supplier still lists the selected code at the stored supplier cost. A changed or unavailable plan is rejected before the wallet debit until a fresh sync is performed.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:135b64d4d4bcda4408478551cb2bc1197e218fbc2d3603f531da1a3aa68e1666 -->

Completed data orders record the supplier-reported `net_amount` as actual supplier cost when available. Gross profit is customer revenue minus that cost. Configure all three estimated fee fields per plan to estimate net profit; leave fields empty when the expense is unknown. Reports show incomplete cost and fee counts and exclude pending and failed orders from realized profit. Orders created before this migration have no environment or supplier-cost snapshot and are excluded from these reports. Sandbox purchase amounts are simulated and must not be treated as live supplier costs. Synchronize the live catalogue and review prices separately before live use.

<!-- /coderabbit-ai-generated:v1 -->

## Sandbox check

1. Configure the sandbox variables described in `VTUNG-SETUP.md`, including `CRON_SECRET`, without sharing secrets in chat.
2. Run the new migration in the sandbox database and deploy the code to a test deployment. In **Data pricing & profit**, sync and note the count for each network; inspect any failed or empty network in VTU.ng.
3. Set a test markup and fee estimates. Confirm customer and reseller prices. Disable a plan and confirm it cannot be ordered; restore it afterward.
4. With a test wallet, follow the success, failure and pending phone cases in `VTUNG-SETUP.md`. Check for one debit, a single refund on failure, and no realized sale while pending. Confirm the completed order appears in the profit report with actual cost when VTU.ng reports it.
5. If an order remains processing, inspect Activity and VTU.ng webhook history before retrying. Do not use a fresh idempotency key to retry an unresolved payment.

The local automated checks use synthetic fixtures. A real sandbox sync and purchase still require a configured VTU.ng account, Vercel deployment and Supabase test database.
