# API and MCP plan

The assistant and a future storefront talk to this ERP over `/api/v1`. They do not open the database. Money math stays in `src/lib`. Amounts are whole LKR.

## Keys

The owner mints a key on `/settings/api-keys`. The database stores a 12-character prefix and a SHA-256 hash, never the secret. The secret is `nl_live_` plus 32 base64url characters and is shown once. Revoke sets `revokedAt`. The row stays.

Scopes the screen offers:

- `catalog:read` — active products, published collections, open discounts, sell prices, available quantity. No cost.
- `stock:read` — on-hand, reserved, and available for one SKU. No cost.
- `reports:read` — Colombo today summary and the attention list, including profit. Label: "Shop summary, including profit."

`orders:write` is reserved. The screen does not offer it. There is no `POST /api/v1/orders`.

`GET /api/v1/health` needs no key.

A missing, empty, unknown, or revoked bearer token is `401` with "Send a valid API key as a bearer token." A valid key without the scope is `403` with "This key cannot do that." A bad query is `400` with "Check the query and try again." More than 60 calls a minute for one key is `429` with code `invalid` and `Retry-After`.

## Endpoints

| Method and path | Scope | Returns |
| --- | --- | --- |
| `GET /api/v1/health` | none | `{ ok, version }` |
| `GET /api/v1/products` | `catalog:read` | Active products and variants |
| `GET /api/v1/products/{id}` | `catalog:read` | One active product, or 404 |
| `GET /api/v1/stock?sku=` | `stock:read` | `{ sku, onHand, reserved, available }` |
| `GET /api/v1/collections` | `catalog:read` | Published collections and active product ids and names |
| `GET /api/v1/discounts` | `catalog:read` | Discounts whose window contains now |
| `GET /api/v1/summary` | `reports:read` | Today: revenue, collected, orders, gross profit, net profit, outstanding |
| `GET /api/v1/attention` | `reports:read` | Low stock, unpaid invoices, draft count, owed to suppliers |

List routes use `limit` (default 50, max 100) and `offset`. `page.next` is the next offset or null.

## Idempotency

`idempotencyDecision` is ready for a later order route. No route calls it. The same key and body would replay. A different body would be `409` `conflict`.

## MCP contract

Not implemented. One assistant holds one key. A marketing key cannot call `today`.

| Tool the assistant would call later | HTTP |
| --- | --- |
| `store_health` | `GET /api/v1/health` |
| `list_products` | `GET /api/v1/products` |
| `stock_for_sku` | `GET /api/v1/stock?sku=` |
| `today` | `GET /api/v1/summary` and `GET /api/v1/attention` |
