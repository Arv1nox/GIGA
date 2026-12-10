# Booking emails (confirmed, completed receipt, declined)

Emails go to the customer and the provider when a booking's status changes. The receipt email has the receipt attached as an .html file.
Uses Brevo's free plan (about 300 emails a day). No domain needed: you verify your support email as the sender.

1. Create a free account at brevo.com.
2. Brevo > Senders, Domains & Dedicated IPs > Senders > Add a sender. Use your support email and click the verification link Brevo sends to it.
3. Brevo > top-right menu > SMTP & API > API Keys > Generate a new API key. Copy it (starts with `xkeysib-`).
4. Supabase > Edge Functions > Deploy a new function > Via Editor. Name it `booking-emails`, paste `functions/booking-emails/index.ts`, deploy. Turn **Verify JWT off** for this function.
5. Supabase > Edge Functions > Secrets, add:
   - `BREVO_API_KEY` = the key from step 3
   - `EMAIL_FROM` = your verified support email
   - `EMAIL_FROM_NAME` = GIGAribo
   - `WEBHOOK_SECRET` = a long random password you make up
6. Supabase > Database > Webhooks > Create webhook:
   - Table: `bookings`, event: **Update** only
   - Type: Supabase Edge Functions, function: `booking-emails`
   - HTTP header: `Authorization` = `Bearer ` + the same WEBHOOK_SECRET
7. Test: accept a booking, then mark it completed. If no email arrives, check the function's logs and your spam folder.

Tip: if your support email is Gmail or Yahoo, emails can land in spam. A custom domain fixes that later.

The commission rates inside `functions/booking-emails/index.ts` must match `constants/commission.ts`.