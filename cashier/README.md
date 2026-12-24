# BARAMEEL Cashier V4

Standalone cashier application under `/cashier/`, deployed from the `clean-development` branch of BARAMEEL-DAY08. BARAMEEL WORLD entry points and player/game data remain separate.

## Test access

| Cashier | Code | Temporary PIN |
|---|---|---|
| amr | `amr` | `1111` |
| tasnim | `tasnim` | `2222` |

Change these temporary PINs from the Owner console as soon as testing begins.

## Screens

- `/cashier/` — login.
- `/cashier/shift-start.html` — open shift, opening float and first physical order serial; add a new paper book mid-shift using the next expected serial.
- `/cashier/pos.html` — CD System item entry / customer order QR scan and Marks redemption.
- `/cashier/review-order.html` — Review Order with Edit, Cancel Order and Issue Order.
- `/cashier/order-slip.html` — order/paper number and preparation checklist; no printer action.
- `/cashier/shift-end.html` — sales summary, withdrawals, denomination count and reconciliation.
- `/cashier/owner.html` — Owner-only cashier and item management.

## Catalogue and prices

The 24 active products from the approved price sheet are loaded in `public.items`. Marks are the primary price; EGP is derived at 10 Marks = 1 EGP. The catalogue uses M01, D01 and S01. T01 has no family assignment. Drinks (D01 / Volume) are 200 Marks / EGP 20.

The Owner can change names, family, Marks price and active/inactive status. EGP is recalculated by the server when a Marks price is saved.

## Money and shift control

- Customer Marks use the existing `players.marks` wallet. Redemption is capped by the amount due and deducted only when the order is issued; the change is recorded in `marks_transactions`.
- Cashier orders require received cash to cover the due amount; change is calculated server-side.
- Printed order numbers are the continuous physical paper serials entered when a shift starts. Each issued or skipped number is consumed exactly once; the next shift starts at the last consumed serial + 1. When a paper book is changed mid-shift, the next expected order number becomes the new book's starting serial. There is no 50-form limit or 1/50 counter. Internal notebook offsets are database bookkeeping only and are never shown to cashiers.
- Customers can open `/customer-order.html` from BARAMEEL WORLD, select catalogue items and generate a QR order. The authenticated `customer-orders` Edge Function returns the active catalogue and creates a pending order with a 15-minute expiry. Cashiers scan that order QR from the separate QR ORDER tab; it is not the customer-wallet/Marks QR.
- Shift closing subtracts opening float and recorded withdrawals from denomination-counted cash, then compares net count against order cash received less change.

## Owner access

The first Owner signs in with an existing Supabase Auth email/password at `/cashier/owner.html` and claims Owner access with the one-time activation code shared privately. It is single-use and expires. Later Owners can only be enabled by an active Owner. Never put Supabase service-role/secret keys in browser files.

## Server functions

- `cashier-auth`: cashier code/PIN, 12-hour hashed sessions, rate-limited login and revocation.
- `cashier-api`: cashier-only shifts, orders, catalogue read, customer Marks lookups, withdrawals and reconciliation.
- `cashier-owner`: Owner bootstrap, staff/price administration and audit log.
- `customer-orders`: authenticated player-side pending QR order creation.

All cashier data tables have RLS enabled and direct `anon`/`authenticated` table access revoked. Sensitive writes run through service-role Edge Functions and database transactions.

## GitHub Pages

GitHub Pages uses Jekyll. Cashier HTML pages have explicit front matter/permalinks and `_config.yml` includes the `cashier` directory. Preserve these when adding routes.
