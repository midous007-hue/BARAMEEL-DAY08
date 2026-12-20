# Cashier V4 implementation record

Applied to Supabase project `gwsbvhgkrcoksygmxdvm` as migration `20261220130006_cashier_v4_operations_and_catalogue`.

The migration creates the product catalogue, settings, shifts, notebooks, order and order-item snapshots, cash withdrawals, Marks transaction ledger and cashier operational RPCs. PostgreSQL identity and row locks guarantee global order numbers and notebook paper numbers. Cashier operations are isolated from BARAMEEL WORLD player/game tables.

## Deployment
- Edge Functions: cashier-auth, cashier-api, cashier-owner and customer-orders.
- GitHub Pages: `clean-development` branch, route `/cashier/`.
- Product catalogue: 24 active items; 10 Marks = EGP 1.
