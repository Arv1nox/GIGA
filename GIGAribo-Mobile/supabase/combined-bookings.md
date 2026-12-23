# Combined bookings setup

This is a manual Supabase schema change; it has **not** been applied to a hosted project. Back up production and run it first on a Supabase staging project.

1. In the Supabase SQL editor, run `address-books.sql` if it has not been run already.
2. Install the official offline PSGC/Barangay directory used by coverage validation. From `GIGAribo-Mobile/`, run `node supabase/places.cjs | psql "$SUPABASE_DB_URL"` using the project’s database connection, or export the generated SQL and run it in the SQL editor. The script is repeatable and does not grant the app direct access to the table.
3. Before adding the unique schedule index, check that existing data has no conflicting active bookings:

```sql
select owner_id, scheduled_date, time_slot, count(*)
from public.bookings
where status not in ('declined','cancelled') and time_slot not like 'Flexible%'
group by owner_id, scheduled_date, time_slot having count(*) > 1;
```

Resolve any genuine duplicate reservations before proceeding.

4. Run `combined.sql` in the SQL editor. It adds booking notes and item counts without changing existing bookings, adds locked item-price/name snapshots, participant-only read policies and provider-only status updates, and exposes the atomic booking, availability and customer-cancellation RPCs. Existing single-service records remain item-count `0` and keep the existing workflow.
5. Publish the updated application and, if the booking email webhook is enabled, deploy the updated `booking-emails` Edge Function so receipts show the itemized snapshot. Confirm migrations and RLS in staging before production.

The booking RPC reads authenticated user identity, saved address, live service prices, provider, coverage, current availability and payment methods on the server. The client must not be granted direct insert or item-update access. `tests/database.sh` runs the migrations against an isolated local PostgreSQL fixture; it never connects to a Supabase project.

Terms and privacy copy are a draft. Obtain review from qualified Philippine privacy and consumer-protection counsel before public launch. This work is not legal certification.
