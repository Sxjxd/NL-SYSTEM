# API and MCP plan

The storefront and later assistants talk to this ERP over `/api/v1`. They do not open the database. Money math stays in `src/lib`. Amounts are whole LKR.

## Keys

Each business can mint a key. The database stores a prefix and a SHA-256 hash, never the secret. A key has scopes and can be revoked. The secret is shown once, when it is created.

Scopes:

- `catalog:read` — active products, sell prices, available quantity
- `stock:read` — on-hand and reserved counts, still no cost
- `orders:write` — create a sale or pre-order
- `reports:read` — sales summary for the owner key only

`GET /api/v1/health` needs no key. `GET /api/v1/products` needs `catalog:read` and returns only Active products.

## Errors

```json
{ "error": { "code": "unauthorized", "message": "Send the API key as a bearer token." } }
```

Codes: `unauthorized`, `forbidden`, `not_found`, `invalid`, `conflict`.

## Pagination

List routes take `limit` (max 100) and `offset`. The body includes `page.next`, which is the next offset or null.

## Idempotency

`POST /api/v1/orders` will require an `Idempotency-Key` header. The first response is stored on `IdempotencyKey` for that business. The same key and the same request returns that response. A reused key with a different body returns `conflict`. The table is in place. The order route is not built yet.

## Endpoints to add next

- `GET /api/v1/products/{id}` — one active product
- `GET /api/v1/stock` — availability by SKU (`stock:read`)
- `POST /api/v1/orders` — a sale or pre-order and its deposit (`orders:write`, idempotency key)
- `GET /api/v1/orders/{id}` — status for the storefront
- `GET /api/v1/summary` — revenue, orders, and what needs attention today (`reports:read`, owner scope)
- `GET /api/v1/attention` — low stock after incoming orders, unpaid balances, drafts

Costs, suppliers, and customer lists stay off these routes.

## MCP

An MCP server would be a thin wrapper. It holds one API key and exposes tools that call these routes:

- `store_health` → `GET /health`
- `list_products` → `GET /products`
- `stock_for_sku` → `GET /stock?sku=`
- `today` → `GET /summary` and `GET /attention`

An owner can then ask an assistant how the shop is doing and what needs attention, and the assistant only sees what that key allows. A marketing key cannot read profit. An owner key can.
