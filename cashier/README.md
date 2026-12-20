# BARAMEEL Cashier Foundation

This app is mounted under `/cashier/` and remains isolated from the existing BARAMEEL WORLD application.

## Initial cashier access

| Name | Cashier code | Temporary PIN |
|---|---|---|
| amr | amr | 1111 |
| tasnim | tasnim | 2222 |

The names are also the initial cashier codes. The numeric values are temporary PINs. Change both later in the Owner management screen.

## Security

- PINs are stored as bcrypt hashes in `public.cashier_staff`, never in public browser files.
- Login and session checks run through the `cashier-auth` Edge Function.
- Five failed attempts for a cashier-code/device fingerprint within 15 minutes trigger a temporary block.
- Cashier sessions use random tokens stored only as hashes and expire after 12 hours.
- Each session check re-checks `cashier_staff.is_active`. Disabling a cashier makes their next server request fail, even if their browser still holds a previous session token.
- Direct Data API access to the cashier tables is revoked from `anon` and `authenticated`. Edge Functions access them with the service role.
- Owner actions run through `cashier-owner`, require a valid Supabase Auth user, and then verify that user ID against `public.cashier_owners`.

## Owner bootstrap

The Owner Auth identity has not been assigned yet. The project already has existing Auth users, and the correct Owner account must be identified before granting that permission. After the Owner email is confirmed, its Auth UID can be added to `public.cashier_owners`. Do not put a service-role key or an Owner PIN in GitHub Pages.

## Next build

This commit adds the login/session foundation only. The approved Item Entry, Review Order (the version with Cancel Order), Order Slip, Shift Start, QR Scan, and Shift End screens will be added under `cashier/` in a separate step.
