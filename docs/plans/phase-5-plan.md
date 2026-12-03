# Phase 5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Nitro Labs per-person logins with server-enforced roles, an owner-only activity log that cannot be edited, Active/Draft products for a future storefront, and a versioned `/api/v1` an assistant can call to see how the shop is doing.

**Architecture:** One capability matrix in `src/lib/permissions.ts` is the only allow-list. Every page, server action, and cookie-authenticated route calls `requireCapability` from `src/lib/actor` data that fails closed. Sensitive numbers are removed in a projection **before** they reach a client component. Audit rows are written in the same database transaction as the change, and a Postgres trigger rejects updates and deletes. `/api/v1` is a separate door: hashed keys and scopes, no session cookie, no cost fields except on `reports:read`.

**Tech Stack:** Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Prisma 6, Supabase Postgres, Vitest, integer LKR, business id `biz_nitro_labs`.

## Global Constraints

- Do not apply SQL to the production Supabase database. Do not run `prisma db push` or `prisma migrate` against `DATABASE_URL` unless it is a local database you created yourself.
- Do not delete or rewrite financial or stock history. Archive, void, or append.
- Amounts stay whole LKR integers. No floats.
- The existing owner can still sign in with `AUTH_USERNAME` / `AUTH_PASSWORD`. Do not remove that path.
- The shop timezone is `Asia/Colombo`. Use it for activity dates and "today".
- Reuse `src/components/ui/*` (`Button`, `Card`, `Input`, `Label`, `Select`, `Badge`, `Tabs`, `Table`, `Page*`). Reuse the pre-order stat strip and pills in `src/app/(app)/sales/pre-orders/PreorderBoard.tsx`. Reuse `ActionStateBanner`, `ConfirmActionForm`, and Sonner toasts. Do not invent a second visual language.
- Copy is short. One line of description, not a paragraph of explanation.
- No storefront shopper pages in this repo. No `POST /api/v1/orders` in this phase.
- Money math stays in `src/lib`. The API calls those functions. It does not reimplement them.
- Edit the unapplied migration `prisma/migrations/20261203030000_roles_audit_catalog/migration.sql`. Do not add a second migration. It has not been applied to production.
- Branch from `cursor/phase-5-roles-api-f05e` (this plan already sits on that history). Do not revert the whole branch.

---

## 1. Audit of the current branch

Checked on 3 Dec 2026 against commit `7712354` (PR #6). The app was run locally with `npx next dev --port 3005` on a Postgres 16 database created for this audit. The Phase 5 SQL was replayed with `psql --single-transaction` onto a copy of the schema that did not yet have the new columns. Production was not contacted.

### 1.1 Keep

| Area | Why it stays |
| --- | --- |
| New enum values `SALES_MANAGER`, `MARKETING`, `IT_EXECUTIVE` | They match the owner's roles. `MANAGER` and `STAFF` stay in the enum so old rows still load, and the UI stops offering them. |
| `AppUser.passwordHash`, `AppUser.active`, `Membership.active` | Nullable hash keeps the env-password owner working. Deactivation was tested: a deactivated membership cannot sign in, and an existing cookie is sent to `/login?error=1`. |
| `Product.status` separate from `Product.active` | Archive (`active = false`) stays the in-shop archive. Status is only storefront visibility. |
| Backfill | Replayed SQL: `active = true` stayed `ACTIVE`, `active = false` became `DRAFT`, the owner membership stayed `OWNER` and active. `scripts/verify-roles-audit.sql` returned zero rows. |
| scrypt password hashes and SHA-256 API key hashes | Right primitives. Task 2 makes the scrypt options explicit. A 24-byte key does not need a slow hash. |
| `nl_live_` key prefix, unique `keyHash`, secret returned once | Keep the shape. The create screen does not exist yet. |
| Error JSON `{ error: { code, message } }` and `limit` / `offset` / `page.next` | Keep. Task 10 fills the missing routes and status codes. |
| Dashboard hiding profit cards when `canViewProfit` is false | Keep the idea. The numbers must also be absent from the client payload, and the button must not say "Sales & profit". |
| CSV export and `/api/reports/sales` returning 403 for a sales manager | Tested. Keep those checks. |
| Search omitting customers and invoices when the role lacks `customers` | Tested with a marketing session. The SKU link still points at the edit page. Fix the link. |
| Nav hiding for marketing (only Inventory) and for a sales manager (no Purchases, Expenses, Insights, Team, Activity) | Tested in the browser. Quick actions are not filtered. Fix those. |
| Shared env login after a staff password fails | Keep, but only for `AUTH_USERNAME`. |

### 1.2 Rewrite

| Area | Why |
| --- | --- |
| `src/lib/permissions.ts` | Capabilities are too coarse. `/reports` is allowed by `sales`, so a sales manager opens profit data. `/inventory/:sku/edit` matches `/inventory` and is allowed by `stock`. Unknown paths are allowed for a sales manager. |
| `src/lib/actor.ts` | A session with no membership becomes `role: "OWNER"` and `active: true`. `ensureCurrentMembership` inserts an OWNER membership for whatever username is in the cookie. |
| Audit calls | Most writes log `entityType: "Change"` and `after: { ok: true }`. `updateSku` logs nothing. `recordAudit` swallows errors and runs after the transaction. Stock and Money filters are empty because they look for entity types the writer never uses. |
| Audit immutability | On local Postgres the table owner updated and deleted an `AuditLog` row. RLS is enabled and not forced. The Prisma role bypasses it. |
| Team, Activity, and the storefront-status block | They do not use the pre-order / reports patterns. The password input is `type="text"`. Activity shows `Sajid · sale create` and `Change · inv_1`. Status is a checkbox list beside the table. |
| Projections | `InventoryTable` is a client component and receives `unitCost` even when the column is hidden. The sales ledger and invoice always render gross profit. The reports client receives `unitCost` and stock value. The edit page renders cost and the supplier name with no role check. |
| `/invoices/[invoice]/print` | It is outside the `(app)` layout and has no capability check. A marketing cookie loaded invoice 26101 and received the customer name, phone, and prices. |
| API | `GET /api/v1/products` and `GET /api/v1/health` exist. There is no key screen, no product-by-id, no stock, no summary, no attention, and the idempotency table is unused. A bad key returns 403. OpenAPI lists two paths. |
| Tests | `src/__tests__/access.test.ts` expects a sales manager to be allowed on `/reports`. Nothing asserts that a projection omits cost. |

### 1.3 Findings by severity

**Critical**

1. **Sales manager sees gross profit.** Signed in as the sales manager, `/sales` shows a GP column `LKR 13,000` and `40.6%`. `/sales/26101` shows a Gross profit card and "GP LKR 13,000 · 40.6%". `src/app/(app)/sales/page.tsx` and `InvoiceDetailTabs.tsx` render this for every role that can open sales.
2. **Cost and supplier name on Edit SKU.** Sales manager, marketing, and IT can open `/inventory/DUNK-UK9/edit` (the path rule treats it as stock). The page shows latest unit cost 18500, extra cost 3000, effective cost LKR 19,000, and a stock-in row for Colombo Footwear at LKR 18,500. `updateSku` strips cost writes for non-profit roles, but the read is already on the screen.
3. **Marketing can print an invoice.** `GET /invoices/26101/print` with a marketing cookie returned 200 and included the customer name, phone `0771234567`, and LKR 32,000. IT can do the same. The page never calls `requireCapability`.
4. **Cost is in the browser payload when the column is hidden.** Marketing, IT, and sales-manager inventory HTML contain `"unitCost":19000` and `"unitCost":4200` inside the React flight data. The marketing sort menu still offers "Sort: Margin high → low" and both cost sorts, so the hidden numbers are usable.
5. **Sales manager report is still a profit report.** `/reports` is allowed. The title is "Sales & profit". The page shows Expenses and Owed to suppliers. The client payload includes `grossProfit`, `netProfit`, and stock rows with `unitCost` and `value` (95000 for the Dunk). The CSV button calls an API that correctly returns 403, so the button is a dead end rather than a second leak.
6. **Missing membership becomes owner.** `currentActor` uses `membership?.role ?? "OWNER"` and treats a missing membership as active. `ensureCurrentMembership` upserts an OWNER row for the session username. Any cookie whose user row has no membership is promoted on the next layout load.
7. **The activity log is not a log.** The table owner can `UPDATE` and `DELETE` `AuditLog` (confirmed). `recordAudit` catches errors and continues. Sale create stores `{ created: true }` on entity type `Change`. Price edits are not recorded. The Stock and Money pills show "No activity for this filter yet" after a real sale.

**High**

8. **Team add overwrites an existing person.** `addTeamMember` upserts `AppUser` on `username = email` and sets a new password and role. Adding an email that already exists resets that login. The audit row does not record the previous role.
9. **The owner can be locked out by the action.** The form hides the owner's controls, but `setTeamRole` allows `role: OWNER` and `active: no` on the owner's membership. After that, the env password still authenticates and `currentActor` then rejects the inactive membership. There is no second owner.
10. **Temporary password is a plain text input** (`type="text"` in `TeamForms.tsx`). It stays in the form. There is no "shown once" confirmation, no `ActionStateBanner`, and no confirm before deactivate.
11. **Pages trust the layout header.** Only Team and Activity call `requireCapability`. The layout skips the check when `x-pathname` is empty (`if (pathname && !canVisit(...))`). Unknown paths return true for `OWNER`, `SALES_MANAGER`, and `MANAGER`.
12. **No way to mint a key, and no assistant endpoints.** `generateApiKey` is only used by a unit test. There is no summary or attention route. `GET /api/v1/products` loads every movement for every variant. A wrong bearer token gets 403 "This key cannot read the catalog" instead of 401.
13. **Storefront tools are missing.** No collection, discount, or shop-info model. IT's only status control is the checkbox block on Inventory.

**Medium**

14. **RLS does not constrain Prisma.** New tables enable RLS and revoke `anon` and `authenticated`. `relforcerowsecurity` is false. The migration comment in Phase 2 already says the table owner bypasses RLS. On Supabase the `postgres` role also has `BYPASSRLS`, so `FORCE` would not stop Prisma either. RLS is a Data API backstop, not the role check. The role check has to be in the server.
15. **Password change does not end sessions.** Deactivation does. The cookie is `username:issuedAt` with no version.
16. **Activity UI.** Timestamps are UTC (`2026-11-20 04:31`). "Today" counts the 80 loaded rows, not the day in Colombo. Ids are sliced to 8 characters. Controls are native `<select>` and `<input>`, not `Select` and `Input`. The diff is stored and never shown.
17. **Quick actions and inventory header ignore the role.** Marketing and IT still see New invoice, Receive stock, Reports, Stock-in history, Suppliers, Adjust stock, Add SKU, Purchase orders, and Receive purchase. Several of those redirect away. The pencil still opens Edit SKU.
18. **Search sends marketing to the edit page.** `runGlobalSearch` sets `href` to `/inventory/${sku}/edit` for every role.
19. **New products default to ACTIVE**, so a half-entered SKU would be storefront-visible. Restoring an archived SKU does not change `status`, which is the right default and must stay documented.
20. **Tests encode the leak.** `canVisit("SALES_MANAGER", "/reports")` is expected to be true, and that is the bug.

**Low**

21. Team role cards are four sentences. They claim limits the screens do not keep. The IT card wraps into a cramped box. The deactivated badge replaces the role name, so a deactivated sales manager only says "Deactivated".
22. Inventory filter selects clip to "All categorie" and "Sort: Brand / S". The sales filter bar clips to "All bran" and "Any metho". The sales clipping is pre-existing. Fix the inventory selects while editing that toolbar. Leave the sales filter bar alone except for removing GP.
23. On a 390px screen the sales table and the inventory table run off the right edge with no scroll hint. Marketing's replacement view must be cards. Do not rebuild the new-sale form in this phase.
24. The storefront-status box adds a paragraph the rest of the app does not use. The photo control is a native "Choose File". Leave the file input as it is.
25. API key prefix is 16 characters, which includes 8 characters of the secret. Shorten the displayed prefix.
26. Signing in on `127.0.0.1` while the dev server redirects to `localhost` drops the cookie because the hosts differ. The login route uses `request.nextUrl`. This is a dev-host quirk, not a role bug. Do not "fix" it by hard-coding a host.

---

## 2. Decisions the implementer must follow

These are locked. Section 12 lists the few choices the owner can still overturn. Build the locked version.

1. **Sales manager** can sell, take and edit payments, refund, void, run pre-orders, see customers, see on-hand and reserved stock, adjust a stock count, and see the sell price. They cannot see or write unit cost, margin, gross profit, net profit, expenses, valuation, purchase orders, suppliers, supplier payments, stock-in history, team, activity, backup, import, or API keys.
2. **Marketing** sees the floor list only: photo, brand, model, size, color, on-hand, reserved, available, and the Active/Draft badge. No sell price, no sold quantity, no cost, no customers, no invoices, no edit link.
3. **IT executive** can create and edit products, photos, sell prices, reorder points, and Active/Draft. They can manage collections, discounts, and shop info. They can see on-hand stock and the sell price. They cannot see cost, suppliers, purchases, sales, customers, expenses, profit, team, activity, or backup.
4. **Owner** can do all of the above, including cost and profit.
5. **Legacy `MANAGER`** keeps profit, sales, customers, expenses, stock read, and stock write, matching rows that may already exist. **Legacy `STAFF`** is floor-only. Neither value appears in the Team role select.
6. **One owner.** The action rejects demoting or deactivating the last active OWNER, and rejects an owner deactivating themselves.
7. **New products are created as `DRAFT`.** Existing sellable products stay `ACTIVE` via the backfill. Restoring an archived SKU does not change `status`.
8. **Catalog discounts do not change invoice `discountAmount`.** They are storefront metadata.
9. **Activity is owner-only.**
10. **`reports:read` is the sensitive assistant scope.** It may include profit. Only the owner can mint it. `catalog:read` and `stock:read` never include cost, profit, customers, or suppliers.
11. **No order-create API in this phase.** The scope name `orders:write` is reserved and the UI does not offer it.

---

## 3. Data model and migration

Edit `prisma/schema.prisma` and replace `prisma/migrations/20261203030000_roles_audit_catalog/migration.sql` with the SQL in this section. Keep the reverse comment block at the bottom.

### 3.1 Columns on existing tables

`AppUser`

- `passwordHash String?`
- `active Boolean @default(true)`
- `sessionVersion Int @default(0)` — bumped when the password changes or the user is deactivated

`Membership`

- `active Boolean @default(true)`

`Product`

- `status ProductStatus @default(ACTIVE)` — storefront only. `active = false` remains "archived in the shop".

`AuditLog` — add `summary String`. `before` and `after` stay `Json?` and hold only changed scalars.

`ApiKey` — add `createdByUserId String?` with `onDelete: SetNull`.

### 3.2 New tables

```prisma
model Collection {
  id          String   @id @default(cuid())
  businessId  String
  name        String
  slug        String
  published   Boolean  @default(false)
  position    Int      @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  business Business            @relation(fields: [businessId], references: [id], onDelete: Restrict)
  products CollectionProduct[]

  @@unique([businessId, slug])
  @@index([businessId, position])
}

model CollectionProduct {
  id           String @id @default(cuid())
  businessId   String
  collectionId String
  productId    String
  position     Int    @default(0)

  business   Business   @relation(fields: [businessId], references: [id], onDelete: Restrict)
  collection Collection @relation(fields: [collectionId], references: [id], onDelete: Cascade)
  product    Product    @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@unique([collectionId, productId])
  @@index([businessId])
  @@index([productId])
}

model CatalogDiscount {
  id           String   @id @default(cuid())
  businessId   String
  name         String
  code         String?
  kind         DiscountKind
  amount       Int
  collectionId String?
  startsAt     DateTime?
  endsAt       DateTime?
  active       Boolean  @default(true)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  business   Business    @relation(fields: [businessId], references: [id], onDelete: Restrict)
  collection Collection? @relation(fields: [collectionId], references: [id], onDelete: SetNull)

  @@index([businessId, active])
  @@index([collectionId])
}

model StorefrontSettings {
  businessId      String   @id
  publicName      String
  announcement    String?
  instagramHandle String?
  whatsappPhone   String?
  updatedAt       DateTime @updatedAt

  business Business @relation(fields: [businessId], references: [id], onDelete: Restrict)
}

enum DiscountKind {
  PERCENT
  FIXED_LKR
}
```

`amount` for `PERCENT` is 1–100. `amount` for `FIXED_LKR` is a positive integer. Enforce both in Zod. A Postgres check keeps a percent inside 1–100 and a fixed amount at or above 1:

```sql
ALTER TABLE "CatalogDiscount" ADD CONSTRAINT "CatalogDiscount_amount_check"
CHECK (
  ("kind" = 'PERCENT' AND "amount" BETWEEN 1 AND 100)
  OR ("kind" = 'FIXED_LKR' AND "amount" >= 1)
);
```

`code` is unique per business when present:

```sql
CREATE UNIQUE INDEX "CatalogDiscount_businessId_code_key"
  ON "CatalogDiscount" ("businessId", "code")
  WHERE "code" IS NOT NULL;
```

Add the four models to `TENANT_MODELS` and `TENANT_DELEGATE` in `src/lib/tenant.ts`. Add the relations on `Business` and `Product`.

### 3.3 Backfill rules

- Do not update `Membership.role` for existing rows.
- `Membership.active` and `AppUser.active` default true. Existing people stay able to sign in.
- `AppUser.passwordHash` stays null for the current owner. They keep using the env password.
- `AppUser.sessionVersion` defaults to 0 so cookies issued before this deploy keep working.
- Add `Product.status` as `NOT NULL DEFAULT 'ACTIVE'`, then:

```sql
UPDATE "Product" SET "status" = 'DRAFT' WHERE "active" = false;
```

- Do not insert collections, discounts, keys, or activity rows.
- `StorefrontSettings` is created lazily on first save, not in the migration. `publicName` will default in the app to the `Business.name` when no row exists.

### 3.4 Replacement migration

The file must still be valid as one `psql --single-transaction` script on PostgreSQL 15 or 16. `ALTER TYPE ... ADD VALUE` is legal inside that transaction on these versions. Do not use the new enum values in the same script.

Keep the existing statements for roles, password columns, product status, `AuditLog`, `ApiKey`, and `IdempotencyKey`. Change `AuditLog` so `summary` is `TEXT NOT NULL`. Add `sessionVersion`, `createdByUserId`, the four new tables, the discount check, the partial unique index, the trigger below, and RLS plus revokes for every new table.

```sql
ALTER TABLE "AppUser" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ApiKey" ADD COLUMN "createdByUserId" TEXT;
ALTER TABLE "ApiKey"
  ADD CONSTRAINT "ApiKey_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "AppUser"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ApiKey_createdByUserId_idx" ON "ApiKey"("createdByUserId");

CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$;

DROP TRIGGER IF EXISTS audit_log_no_update ON "AuditLog";
CREATE TRIGGER audit_log_no_update
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
```

For each new table (`Collection`, `CollectionProduct`, `CatalogDiscount`, `StorefrontSettings`, and the three already in the file):

```sql
ALTER TABLE that_table ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON that_table;
CREATE POLICY tenant_isolation ON that_table
  FOR ALL
  USING ("businessId" = current_setting('app.business_id', true))
  WITH CHECK ("businessId" = current_setting('app.business_id', true));
REVOKE ALL ON TABLE that_table FROM PUBLIC;
```

Then the existing `anon` / `authenticated` revoke block, extended to the new tables. `StorefrontSettings` uses `businessId` as its primary key, so the policy column still exists.

Do not `FORCE ROW LEVEL SECURITY`. The app connects as the table owner. A superuser bypasses RLS even when it is forced. Forcing it would not add a role check and can make a non-superuser app role see zero rows because the app never runs `set_config('app.business_id', ...)`.

The reverse comment must drop the trigger and function, the new tables, the new columns, and the discount type. State again that enum values cannot be removed.

### 3.5 Verify SQL

Replace `scripts/verify-roles-audit.sql` with selects that return **zero rows** when the migration is right. Run it only against a local database.

```sql
SELECT 'missing product status' WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'Product' AND column_name = 'status'
);

SELECT id FROM "Product" WHERE "status" IS NULL;

SELECT id FROM "Product" WHERE "active" = false AND "status" = 'ACTIVE';

SELECT id FROM "AppUser" WHERE "sessionVersion" IS NULL OR "active" IS NULL;

SELECT id FROM "Membership" WHERE "active" IS NULL;

SELECT id FROM "AuditLog"
WHERE "businessId" IS NULL OR "actorName" IS NULL OR "action" IS NULL OR "summary" IS NULL;

SELECT id FROM "ApiKey"
WHERE "keyHash" IS NULL OR length("keyHash") < 64 OR "businessId" IS NULL;

SELECT 'audit rls off' WHERE NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'AuditLog' AND c.relrowsecurity
);

SELECT 'audit trigger missing' WHERE NOT EXISTS (
  SELECT 1 FROM pg_trigger
  WHERE tgname = 'audit_log_no_update' AND tgenabled = 'O'
);

SELECT 'discount check missing' WHERE NOT EXISTS (
  SELECT 1 FROM pg_constraint
  WHERE conname = 'CatalogDiscount_amount_check'
);
```

Add `scripts/verify-audit-immutable.sql` for a local database that already has one business:

```sql
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO "AuditLog" (id, "businessId", "actorName", action, "entityType", summary)
SELECT 'verify_tmp_audit', id, 'verify', 'verify', 'Verify', 'verify row'
FROM "Business" LIMIT 1;
UPDATE "AuditLog" SET action = 'tampered' WHERE id = 'verify_tmp_audit';
ROLLBACK;
```

Pass condition: `psql` exits non-zero and stderr contains `AuditLog is append-only`. The `BEGIN` rolls back the insert when the update aborts the transaction. Do not run this against production.

### 3.6 Local proof the implementer repeats

On an empty local database only:

1. Apply the migrations that already exist **before** this file (or `prisma db push` a schema without the Phase 5 columns, then insert one business, one OWNER membership, one `active` product, and one archived product).
2. `psql "$DIRECT_URL" -v ON_ERROR_STOP=1 --single-transaction -f prisma/migrations/20261203030000_roles_audit_catalog/migration.sql`
3. `psql "$DIRECT_URL" -f scripts/verify-roles-audit.sql` prints only empty result sets.
4. The immutable script fails with `append-only`.
5. `SELECT role, active FROM "Membership"` still shows the original owner.

---

## 4. Permission matrix

One object, `ROLE_CAPS`, in `src/lib/permissions.ts`. `canViewProfit(role)` becomes `roleAllows(role, "profit")`. Delete the separate `PROFIT_ROLES` set.

| Capability | OWNER | SALES_MANAGER | MARKETING | IT_EXECUTIVE | MANAGER | STAFF |
| --- | --- | --- | --- | --- | --- | --- |
| profit | yes | | | | yes | |
| sales | yes | yes | | | yes | |
| customers | yes | yes | | | yes | |
| expenses | yes | | | | yes | |
| purchases | yes | | | | | |
| stockRead | yes | yes | yes | yes | yes | yes |
| stockWrite | yes | yes | | | yes | |
| catalogRead | yes | yes | yes | yes | yes | yes |
| catalogWrite | yes | | | yes | | |
| storefront | yes | | | yes | | |
| team | yes | | | | | |
| audit | yes | | | | | |
| backup | yes | | | | | |
| apiKeys | yes | | | | | |

`catalogRead` does not mean "send cost". Cost is `profit`. The projection in section 6 uses the mode, not this flag alone.

Path to capability, first match wins. This exact order:

| Path | Capability |
| --- | --- |
| `/inventory/<sku>/edit` (regex `^/inventory/[^/]+/edit/?$`) | catalogWrite |
| `/settings/api-keys` | apiKeys |
| `/settings` | team |
| `/storefront` | storefront |
| `/activity` | audit |
| `/backup` | backup |
| `/import` | backup |
| `/expenses` | expenses |
| `/insights` | profit |
| `/reports` | sales |
| `/dashboard` | sales |
| `/inventory/purchase-orders` | purchases |
| `/inventory/receive` | purchases |
| `/inventory/suppliers` | purchases |
| `/inventory/stock-ins` | purchases |
| `/inventory/adjust` | stockWrite |
| `/inventory/new` | catalogWrite |
| `/customers` | customers |
| `/sales` | sales |
| `/invoices` | sales |
| `/inventory` | stockRead |
| anything else | deny, except OWNER |

`homeForRole`: `/dashboard` when `sales` is allowed, otherwise `/inventory`.

`inventoryMode(role)`:

- `owner` when `profit` is allowed
- `catalog` when `catalogWrite` is allowed and `profit` is not (IT)
- `floor` when the role is `MARKETING` or `STAFF`
- `shop` otherwise (sales manager)

### 4.1 The only enforcement entry points

`src/lib/access.ts`

```ts
export async function requireCapability(capability: Capability): Promise<Actor> {
  const actor = await currentActor();
  if (process.env.NEXT_PHASE === "phase-production-build") return actor;
  if (!process.env.DATABASE_URL && process.env.NODE_ENV !== "production") return actor;
  if (!actor.active || !actor.userId) {
    throw new AccessError("This account is deactivated.");
  }
  if (!roleAllows(actor.role, capability)) throw new AccessError();
  return actor;
}
```

`currentActor` must not invent an owner:

- No cookie and no `AUTH_PASSWORD` and not production: return the existing local-dev owner (`userId` may be null only in that dev case). `requireCapability` still runs. Dev without a database stays as it is today so `next build` does not need Postgres (`NEXT_PHASE === "phase-production-build"` returns the empty owner and pages that call `requireCapability` must tolerate build-time rendering the same way they do now: the build must not hit the database).
- Cookie present: load `AppUser` by username and the membership for `resolveBusinessId()`. If the user is missing, the membership is missing, or either `active` flag is false, return `{ active: false, role: "", userId }`. Never substitute `"OWNER"`.
- Compare `sessionVersion` on the token with `AppUser.sessionVersion`. Old tokens with no version count as `0`. A mismatch returns `active: false`.

`ensureCurrentMembership`:

- Read the session username.
- If `AUTH_PASSWORD` is set, return immediately unless that username equals `AUTH_USERNAME`.
- Upsert the user. Upsert the membership with `update: {}` and `create: { role: "OWNER" }`. Never change an existing role.

`src/app/(app)/layout.tsx`:

```ts
await ensureCurrentMembership();
const actor = await currentActor();
const pathname = (await headers()).get("x-pathname") ?? "";
if (!actor.active) redirect("/login?error=1");
if (!canVisit(actor.role, pathname)) redirect(homeForRole(actor.role));
```

An empty pathname fails `canVisit` for every role except OWNER.

Every server action in the table below calls `requireCapability` before it reads or writes. Page files that render the data also call it, so a missing header is not enough. `AccessError` on a route returns 403 JSON `{ error: "You do not have access to this." }`. On a server action it returns `{ error: "You do not have access to this." }` and does not throw a stack to the client.

| Action or route | Capability |
| --- | --- |
| `createSale`, `addPayment`, `updatePayment`, `deletePayment`, `setInvoiceStatus`, `voidInvoice`, `updateInvoice`, `processReturn`, `updateDelivery`, `setFulfillmentStatus` | sales |
| `updateCustomer` | customers |
| `createExpense`, `importExpenses` | expenses |
| `receivePurchase`, `createSupplier`, `updateSupplier`, `removeSupplier`, `restoreSupplier`, `updateStockIn`, `createPurchaseOrder`, `setPurchaseOrderStatus`, `receivePurchaseOrder`, `addSupplierPayment`, `voidSupplierPayment` | purchases |
| `setStockCount` | stockWrite |
| `createSku`, `updateSku`, `removeSku`, `restoreSku`, `setCatalogStatus` | catalogWrite |
| `importInventory` | backup |
| `saveLocalBackup`, `GET /api/backup/database`, `GET /api/export/[dataset]` | backup |
| `GET /api/reports/sales` | profit |
| `addTeamMember`, `setTeamRole` | team |
| `GET /api/search` | active actor, then filter inside the handler |
| print page `src/app/invoices/[invoice]/print/page.tsx` | sales |
| insights page | profit |
| reports page | sales, then the projection |
| dashboard page | sales, then the projection |
| inventory pages | stockRead, edit page catalogWrite, receive and suppliers purchases, adjust stockWrite, new catalogWrite |

`GET /api/v1/*` does not call `requireCapability`. It calls `requireApiKey` (section 8). `GET /api/v1/health` stays public.

`AppShell` filters `navItems` with `canVisit`. Filter `quickActions` the same way: New invoice needs `sales`, Receive stock needs `purchases`. The logo `href` is `homeForRole(role)`.

---

## 5. Audit trail

### 5.1 Writer

Replace `recordAudit` so it takes the transaction client and throws:

```ts
export async function recordAudit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  event: {
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    before?: Record<string, string | number | boolean | null> | null;
    after?: Record<string, string | number | boolean | null> | null;
  },
): Promise<void>
```

Use `changedFields` on `before` / `after`. Persist `summary` as given. `actorName` is `actor.name`. `actorUserId` is `actor.userId`. Do not catch errors. Do not call `currentActor` again inside the writer. The action already has the actor from `requireCapability`.

Forbidden keys in `before` and `after`: `password`, `passwordHash`, `token`, `keyHash`, `authorization`. Drop them if a caller passes them. The unit test feeds a password key and expects it to be absent.

`summary` is one sentence a person can read. Examples the callers must use:

- `Sajid counted DUNK-UK9 from 5 to 4.`
- `Sajid changed the sell price of DUNK-UK9 from LKR 32,000 to LKR 34,000.`
- `Sajid recorded LKR 20,000 cash on 26101.`
- `Sajid marked Trefoil Tee as Draft.`
- `Sajid added Maya Marketing as Marketing.`

Format money with `formatLkr` inside the summary string.

### 5.2 What must write a row

Each of these happens inside the same `prisma.$transaction` as the mutation. If the audit insert fails, the mutation rolls back.

| Action | entityType | When |
| --- | --- | --- |
| `setStockCount` | Variant | on-hand count changes |
| `receivePurchase`, `receivePurchaseOrder` | StockIn | stock received, include sku and qty, not a cost figure in the summary (cost goes in `before`/`after` only, and only the owner can open Activity) |
| `updateStockIn` | StockIn | cost or supplier change |
| `createSale` | Invoice | invoice number, total, customer name |
| `updateInvoice` | Invoice | changed totals or lines |
| `voidInvoice` | Invoice | voided |
| `addPayment`, `updatePayment`, `deletePayment` | Payment | amount and method. Void stays a void, not a hard delete. The audit says "removed". |
| `processReturn` | Invoice | quantities and refund amount |
| `setFulfillmentStatus`, `updateDelivery` | Invoice | stage name |
| `createPurchaseOrder`, `setPurchaseOrderStatus` | PurchaseOrder | |
| `addSupplierPayment`, `voidSupplierPayment` | SupplierPayment | |
| `createSku`, `updateSku` | Variant | name, sku, sell price, photo added or removed |
| `setCatalogStatus` | Product | Active or Draft |
| `removeSku`, `restoreSku` | Variant | archived or restored |
| `createSupplier`, `updateSupplier`, `removeSupplier`, `restoreSupplier` | Supplier | |
| `createExpense` | Expense | amount and category |
| `importInventory`, `importExpenses` | Import | counts imported and skipped, not the file body |
| `addTeamMember`, `setTeamRole` | Membership | email and role. Never the password. |
| API key create and revoke | ApiKey | name and prefix. Never the secret. |
| collection, discount, and shop-info saves | Collection, CatalogDiscount, StorefrontSettings | the name and the published or active flag |

Do not log reads, sign-ins, or failed validations.

### 5.3 Activity screen

Owner only. `requireCapability("audit")`.

Data: `prisma.auditLog.findMany` filtered by the pill, the person, and a Colombo calendar day. "Today" and "This week" are `count()` queries, not filters over the 80 displayed rows. Order `createdAt desc`, take 80.

Pills map to `action` prefixes, not to the broken entity-type list:

| Pill | `action` starts with |
| --- | --- |
| All | no filter |
| Stock | `stock.` |
| Prices | `price.` or `product.` or `catalog.` |
| Payments | `payment.` or `supplierPayment.` |
| Sales | `sale.` |
| Pre-orders | `preorder.` |
| Purchases | `purchase.` |
| Products | `product.` or `catalog.` |
| Access | `team.` or `apikey.` |

Use these action strings exactly: `stock.count`, `stock.receive`, `stock.cost`, `price.change`, `payment.add`, `payment.update`, `payment.remove`, `sale.create`, `sale.update`, `sale.void`, `sale.return`, `preorder.stage`, `delivery.update`, `purchase.create`, `purchase.status`, `purchase.receive`, `supplierPayment.add`, `supplierPayment.remove`, `product.create`, `product.update`, `product.status`, `product.archive`, `product.restore`, `supplier.create`, `supplier.update`, `supplier.archive`, `supplier.restore`, `expense.create`, `import.inventory`, `import.expenses`, `team.add`, `team.role`, `apikey.create`, `apikey.revoke`, `collection.save`, `discount.save`, `storefront.save`.

UI, reusing the pre-order shell:

- `Page`, `PageTitle` "Activity", `PageDescription` "Who changed stock, prices, payments, and access."
- One rounded strip of three stats: Today, This week, People. Same classes as the pre-order stat strip (`grid grid-cols-2 overflow-hidden rounded-2xl border ... sm:grid-cols-3`).
- Pills: `inline-flex h-9 shrink-0 rounded-full`, selected `bg-zinc-950 text-white`, in an `overflow-x-auto` row. `aria-pressed` on each.
- Person filter: `Select`. Date filter: `Input type="date"`. Submit with `Button`.
- Each row is a white bordered card: `summary` in `text-sm font-medium`, person name in `text-xs text-zinc-500`, time in Colombo `dd MMM, HH:mm` via `Intl.DateTimeFormat` with `timeZone: "Asia/Colombo"`. No cuid, no raw action id.
- If `before` and `after` have entries, a second line lists `field: old → new` for at most four fields. Money fields pass through `formatLkr`.
- Empty: "Nothing recorded for this filter." Centered, dashed border, the same pattern as today's empty state.
- `src/app/(app)/activity/loading.tsx` copies `reports/loading.tsx` with three short bars and `aria-label="Loading activity"`.

---

## 6. Screen specs

### 6.1 Team (`/settings/team`)

Owner only.

- Title "Team". Description "Who can sign in."
- Do not render the four sentence cards. The role `<select>` labels are enough: Owner is not a choice. Choices are Sales manager, Marketing, IT executive.
- Member rows: name, email, `Badge` with the role (success), and a second neutral badge "Deactivated" when they cannot sign in. Keep both badges. The owner row has no edit form.
- Other rows: `Select` for role, `Select` for Can sign in / Deactivated, `Button` "Save". Deactivate uses `ConfirmActionForm` with title "Deactivate Maya Marketing?" and description "They will be signed out. Their sales stay on the books." Confirm label "Deactivate".
- Add form uses `Label`, `Input`, `Select`, `Button`, and `ActionStateBanner`. Password `Input` is `type="password"` with `autoComplete="new-password"` and `minLength={10}` `maxLength={128}`. A "Show" button toggles the type and sets `aria-pressed`.
- On success the action returns `{ ok: true, password }` once. The form replaces itself with a panel: "Give Maya this password. It will not be shown again." and the password in a read-only `Input`. Do not put the password in the URL. Do not write it to the audit row.
- Toasts stay: "Person added" and "Access updated". Errors use `ActionStateBanner`, not only a toast.
- Mobile is one column. The current stacked form is the layout to keep.

Action rules:

- Zod: name 1–80, email, role in `shopRoles` except the handler rejects `OWNER`, password 10–128.
- If an `AppUser` already exists for that email or username, return `{ error: "This person already has a login. Change their role instead." }` Do not reset their password.
- `setTeamRole` loads the membership in the current business. Reject a missing row. Reject changing an OWNER to another role. Reject deactivating an OWNER, including yourself. Reject a non-owner actor (already handled by `team`).
- Hash with scrypt `N: 16384, r: 8, p: 1`, salt 16 bytes, stored as `scrypt$N$r$p$salt$hash` so the options are in the string. `verifyPassword` must accept the old `scrypt$salt$hash` strings already produced by this branch and the new form.
- Bump `sessionVersion` when the password is set and when `active` becomes false.

### 6.2 Inventory and Active / Draft

Remove `CatalogStatusForm` (the checkbox list and the paragraph).

**Owner mode** keeps `InventoryTable` with cost, margin, and valuation. The product cell `Badge` becomes a submit button:

- Active: `Badge tone="success"` inside a button, label `aria-label={"Mark " + modelName + " draft"}`.
- Draft: `Badge tone="warning"`, `aria-label={"Mark " + modelName + " active"}`.
- The button posts `setCatalogStatus` for that one `productId`. No confirm. Selling does not check `status`.
- Page description stays one line: "Draft is hidden on the future storefront. The shop can still sell it."
- Widen the sort `Select` so "Sort: Brand / SKU" and "All categories" are fully visible (`min-w-[11rem]`).
- Header links: show each link only when `canVisit` is true for that href.

**Shop mode** (sales manager): same table without Cost, Margin, the valuation phrase in the header, and without edit, archive, or status buttons. Do not pass `unitCost` or `stockValue` into the client component. Sort options are brand, stock, and sold only.

**Catalog mode** (IT): shop mode plus sell price, status button, edit link, and Add SKU. No cost, no margin, no receive, no suppliers, no purchase orders, no stock-in history, no adjust.

**Floor mode** (marketing and legacy staff): do not render `InventoryTable`. Render a new server-built list `AvailabilityList` (client only for the search box):

- Cards, `grid gap-2 sm:grid-cols-2 xl:grid-cols-3`.
- Each card: 40px photo or nothing, brand and model, size and color, three figures On hand / Reserved / Available. Available is `max(0, onHand)` from `stockPosition`, labeled "Available".
- Status badge is not a button.
- Pills: All, In stock, Out. In stock means available > 0.
- Search filters the cards by sku, brand, model, size, color.
- Empty: "Nothing in stock matches."
- No price, no sold count, no pencil.

The server function `projectInventory(rows, mode)` returns the DTO. The floor and shop DTOs' TypeScript types do not include `unitCost`. A test imports a row with `unitCost: 18500` and asserts `JSON.stringify(projectInventory([row], "floor"))` does not contain `18500`, `unitCost`, `stockValue`, or `margin`.

### 6.3 Edit SKU

`src/app/(app)/inventory/[sku]/edit/page.tsx` calls `requireCapability("catalogWrite")` before the query.

When the actor lacks `profit`:

- Do not query suppliers.
- Do not pass `latestStockIn`, `effectiveCost`, or supplier names to `EditSkuForm` or `StockInHistory`.
- Do not render `StockInHistory`.
- Remove the "Stock-in history" link.
- Description: "Photos, sizes, and the sell price."

`updateSku` already ignores cost fields without `profit`. Keep that, and also omit those inputs from the form so they are not posted. `createSku` sets `status: "DRAFT"` on the product it creates. The success toast stays. Audit `product.create` and `price.change` when the sell price differs.

### 6.4 Sales and reports

`src/app/(app)/sales/page.tsx`: when `!canViewProfit`, omit the GP column and do not put `stats.gp` or `stats.margin` in the row markup. Compute them only inside `if (showProfit)`.

`InvoiceDetailTabs`: add `showProfit: boolean`. When false, omit the gross-profit card and the "GP … margin" line under revenue. The parent passes `showProfit` and passes `gp: 0` only when `showProfit` is true. When false, pass `gp: null` and do not format a profit number at all.

`loadSalesReport` returns `showProfit`. Add `toClientReport(report)`:

- If `showProfit`, return the report as it does today.
- If not, return revenue, collected, orders, units, average order value, refunds, outstanding, pre-order deposits, pre-order due, open rows (invoice number, customer name, balance), low-stock rows **without** `unitCost` and **without** `value`, and dead-stock rows as `{ sku, label, onHand }` only. Set expenses, cogs, gross profit, net profit, margin, supplier owed, and stock value to `null` and do not include the keys.

`SalesDashboard` hides a tile when its value is `null`. Title is "Sales & profit" only when `showProfit`, otherwise "Sales". Hide the Expenses text, the supplier tile, the CSV link, and the "no cost" warning when `showProfit` is false. CSV stays owner-only because the route requires `profit`.

Dashboard: keep the profit cards behind `showProfit`. The outline button says "Sales" and links to `/reports` for a sales manager, and "Sales & profit" for the owner. Do not format COGS or profit unless `showProfit`.

Do not redesign the new-sale form or the sales filter widths.

### 6.5 Print, search, shell

Print page: `await requireCapability("sales")` before `prisma.invoice.findFirst`. A marketing request redirects via the thrown error boundary only if it is uncaught. Catch `AccessError` is awkward in a server component. Instead call `currentActor` and `redirect(homeForRole(actor.role))` when `!roleAllows(actor.role, "sales")` or `!actor.active`.

Search:

- No `customers` capability: `customers: []` and `invoices: []` (already done).
- Floor mode: SKU subtitle is brand, model, size, color. `href` is `/inventory`.
- Catalog mode: `href` is the edit page.
- Shop mode: `href` is `/inventory`.
- Do not select cost columns.

### 6.6 Settings that are new

`/settings/api-keys` is specified in section 8. There is no other settings page. Team stays at `/settings/team`. Shop info lives under `/storefront`, not under a new settings hub.

---

## 7. Collections, discounts, and shop info

They fit in this phase because they do not touch invoices, stock, or cost. IT and the owner manage them. The API only reads published collections and active discounts.

Route `/storefront`. `requireCapability("storefront")`. One page, `Tabs` with three triggers: Collections, Discounts, Shop.

**Collections**

- List: name, product count, `Badge` Published or Hidden.
- Add: name. Slug is `name` lowercased, spaces to hyphens, other characters stripped. If the slug exists, append `-2`, `-3`.
- A collection's products: checklist of products, saved as `CollectionProduct` rows with `position` 0..n in the order shown. Up and Down buttons move a row. Do not add a drag library.
- Empty: "No collections yet."
- Unpublished collections are hidden from `/api/v1`. Draft products can sit in a collection but the API skips them.

**Discounts**

- Fields: name, optional code (blank means automatic), kind Percent or Fixed amount, amount, optional collection, start date, end date, active.
- Reject percent outside 1–100, fixed amount under 1, and an end date before the start date.
- Description line: "For the future storefront. Invoices in the shop are unchanged."
- Empty: "No discounts yet."

**Shop**

- Fields: public name (required), announcement, Instagram handle, WhatsApp number.
- Save upserts `StorefrontSettings` for the current business.
- Empty state is the form itself, with `publicName` prefilled from `Business.name`.

Audit each save with `collection.save`, `discount.save`, or `storefront.save`.

---

## 8. API and MCP

### 8.1 This phase

| Method and path | Auth | Returns |
| --- | --- | --- |
| `GET /api/v1/health` | none | `{ "ok": true, "version": "v1" }` |
| `GET /api/v1/products` | `catalog:read` | Active, non-archived products. Page of `{ id, brand, name, category, status, variants: [{ sku, size, color, price, available }] }`. |
| `GET /api/v1/products/{id}` | `catalog:read` | One product, same shape, or 404 `{ error: { code: "not_found", message: "Product not found." } }`. Draft and archived are 404. |
| `GET /api/v1/stock?sku=` | `stock:read` | `{ sku, onHand, reserved, available }`. Unknown sku is 404. No cost. |
| `GET /api/v1/collections` | `catalog:read` | Published collections and their active products' ids and names. |
| `GET /api/v1/discounts` | `catalog:read` | Active discounts whose window contains `now`. `{ id, name, code, kind, amount, collectionId }`. |
| `GET /api/v1/summary` | `reports:read` | Colombo today: `revenue`, `collected`, `orders`, `grossProfit`, `netProfit`, `outstanding`. |
| `GET /api/v1/attention` | `reports:read` | `lowStock` (sku, name, onHand, incoming), `unpaid` (invoiceNo, customerName, balance), `draftCount`, `owedToSuppliers` as one integer. |

Pagination on every list: `limit` default 50, max 100, min 1. `offset` default 0, min 0. Non-numeric values use the default. Body:

```json
{ "data": [], "page": { "limit": 50, "offset": 0, "next": null } }
```

`next` is `offset + limit` when one extra row exists, otherwise `null`. Fetch `limit + 1` rows and slice.

Errors, status matches code:

| Situation | HTTP | code |
| --- | --- | --- |
| No `Authorization: Bearer` header, empty token, unknown hash, revoked key | 401 | unauthorized |
| Key is valid and lacks the scope | 403 | forbidden |
| Bad query | 400 | invalid |
| Missing product or sku | 404 | not_found |
| Same idempotency key, different body (helper only, no route yet) | 409 | conflict |

Messages:

- 401: "Send a valid API key as a bearer token."
- 403: "This key cannot do that."
- 400: "Check the query and try again."

`requireApiKey` hashes the bearer token with SHA-256 and looks up `keyHash`. It does not look up by prefix. On success it updates `lastUsedAt`. Use `prismaBase` and the key's `businessId` for the query filter. Do not trust a business id from the client.

In-memory limit: 60 requests per minute per key id, same style as `src/lib/login-rate-limit.ts`. When limited, return 429 with `code: "invalid"` and `Retry-After`. A second server instance has its own counter. That is acceptable for this phase.

Key format stays `nl_live_` plus 32 characters of base64url from `randomBytes(24)`. Display prefix is `token.slice(0, 12)` (`nl_live_` plus 4 secret characters). Store the SHA-256 hex only.

`idempotencyDecision` in `src/lib/idempotency.ts`:

```ts
export function idempotencyDecision(
  stored: { requestHash: string; responseCode: number; response: unknown } | null,
  requestHash: string,
):
  | { kind: "fresh" }
  | { kind: "replay"; responseCode: number; response: unknown }
  | { kind: "conflict" } {
  if (!stored) return { kind: "fresh" };
  if (stored.requestHash !== requestHash) return { kind: "conflict" };
  return { kind: "replay", responseCode: stored.responseCode, response: stored.response };
}
```

`requestHash` is SHA-256 hex of the raw request body string. No route calls this yet. The tests do.

### 8.2 Key screen

`/settings/api-keys`, capability `apiKeys`.

- List: name, prefix, scope badges, created date in Colombo, last used or "Never", and Revoke.
- Revoke uses `ConfirmActionForm`. Set `revokedAt`. Do not delete the row.
- Create: name, and checkboxes `catalog:read`, `stock:read`, `reports:read`. At least one. `reports:read` label: "Shop summary, including profit."
- After create, the page shows the full token once and the sentence "Copy this key now. It will not be shown again."
- The table never renders `keyHash` or the token.

### 8.3 OpenAPI

Replace `docs/openapi-v1.yaml` so every route in the table above is a path, with the bearer scheme, the query params, the 200 schema, and the error schema. Integer fields are `type: integer`. Say amounts are LKR.

### 8.4 Not this phase

- `POST /api/v1/orders` and any write that creates an invoice, payment, or movement.
- A running MCP server, a new package, or a Cursor plugin.
- Customer lists, supplier lists, and cost on `catalog:read` or `stock:read`.
- Webhooks, OAuth, and expiring keys. Revoke is the off switch.

Write `docs/api-and-mcp-plan.md` to match this section. The MCP paragraph stays a contract, not an implementation:

| Tool the assistant would call later | HTTP |
| --- | --- |
| `store_health` | `GET /api/v1/health` |
| `list_products` | `GET /api/v1/products` |
| `stock_for_sku` | `GET /api/v1/stock?sku=` |
| `today` | `GET /api/v1/summary` and `GET /api/v1/attention` |

An assistant holds one key. A marketing key cannot call `today`.

---

## 9. Test plan

`npm run test` must pass. Add or replace these files. Do not point tests at a network database.

### 9.1 `src/__tests__/access.test.ts`

Replace the expectations that allow a sales manager onto profit screens. Cover every role against every capability and these paths:

- Marketing can open `/inventory` and cannot open `/sales`, `/sales/26101`, `/customers`, `/reports`, `/insights`, `/expenses`, `/inventory/DUNK-UK9/edit`, `/inventory/receive`, `/invoices/26101/print`, `/settings/team`, `/activity`, `/storefront`, `/backup`.
- IT can open `/inventory`, `/inventory/new`, `/inventory/DUNK-UK9/edit`, `/storefront` and cannot open `/sales`, `/reports`, `/inventory/purchase-orders`, `/inventory/adjust`, `/activity`.
- Sales manager can open `/dashboard`, `/sales`, `/customers`, `/inventory`, `/inventory/adjust`, `/reports`, `/invoices/26101/print` and cannot open `/insights`, `/expenses`, `/inventory/purchase-orders`, `/inventory/DUNK-UK9/edit`, `/activity`, `/settings/team`, `/backup`.
- Owner can open all of those.
- `canVisit("SALES_MANAGER", "/no-such-page")` is false.
- `canVisit("OWNER", "/no-such-page")` is true.
- `canViewProfit` is true only for `OWNER` and `MANAGER`.

### 9.2 `src/__tests__/projections.test.ts`

Build one inventory row, one sales report object, and one invoice stats object that contain cost and profit. Assert:

- `floor`, `shop`, and `catalog` projections do not contain `unitCost`, `stockValue`, `margin`, `cogs`, or `grossProfit`.
- `floor` does not contain `targetPrice` or `soldQty`.
- `shop` and `catalog` do contain `targetPrice`.
- `owner` does contain `unitCost`.
- `toClientReport` without profit does not contain `grossProfit`, `unitCost`, `owedToSuppliers`, or `expenses` as a number. It does contain `revenue` and `outstanding`.
- Catalog API mapper `toCatalogProduct` given a variant with `unitCost: 18500` returns JSON without `unitCost`, `cost`, `supplier`, or `margin`.

### 9.3 `src/__tests__/audit.test.ts`

- `changedFields` still returns only the changed keys.
- `sanitizeAuditPayload({ price: 1, password: "x", keyHash: "y" })` returns `{ price: 1 }`.
- `idempotencyDecision` returns `fresh`, `replay`, and `conflict` for the three input shapes.
- `hashApiKey` is stable and the prefix length is 12.
- The migration file's text includes `audit_log_no_update` and `AuditLog is append-only`. Read the file from disk in the test.

### 9.4 Role-leak checks that are manual

After `npm run test` and `npm run build`, on a local database only, sign in as each role and confirm:

- Marketing inventory cards show on-hand and do not show a rupee amount. View source does not contain the seeded unit cost.
- Marketing `GET /invoices/<known>/print` redirects to `/inventory`.
- Sales manager sales page has no GP column. Invoice page has no Gross profit card.
- Sales manager edit URL redirects to `/inventory`.
- IT edit page has no unit-cost input and no supplier table.
- Activity Stock pill shows the receive or count sentence after one stock change.
- Deactivating a staff user makes their existing cookie land on `/login?error=1`.
- The owner env login still opens the dashboard.

---

## 10. Ordered tasks

### Task 1: Permission matrix

**Files:**

- Modify: `src/lib/permissions.ts`
- Test: `src/__tests__/access.test.ts`

**Interfaces:**

- Produces: `Capability`, `roleAllows`, `canVisit`, `canViewProfit`, `homeForRole`, `inventoryMode`, `shopRoles`, `shopRoleLabels`

- [ ] **Step 1: Write the failing test**

Replace `src/__tests__/access.test.ts` with the cases in section 9.1. Include `expect(canVisit("SALES_MANAGER", "/reports")).toBe(true)` and `expect(canVisit("SALES_MANAGER", "/insights")).toBe(false)` and `expect(canVisit("MARKETING", "/invoices/26101/print")).toBe(false)`.

- [ ] **Step 2: Run the test**

Run: `npx vitest run src/__tests__/access.test.ts`

Expected: FAIL. `canVisit` is not yet denying print or edit, and `inventoryMode` is missing.

- [ ] **Step 3: Implement `src/lib/permissions.ts`**

Use the matrix and path table in section 4. `canViewProfit` calls `roleAllows(role, "profit")`.

- [ ] **Step 4: Re-run the test**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/permissions.ts src/__tests__/access.test.ts
git commit -m "Enforce the Phase 5 role matrix in one module."
```

### Task 2: Actor fails closed

**Files:**

- Modify: `src/lib/actor.ts`
- Modify: `src/lib/auth.ts`
- Modify: `src/lib/session-token.ts`
- Modify: `src/lib/password.ts`
- Modify: `src/lib/access.ts`
- Test: `src/__tests__/session-version.test.ts`

**Interfaces:**

- Consumes: `roleAllows`
- Produces: `currentActor(): Promise<Actor>`, `readSession(token): Promise<{ username: string; version: number } | null>`, `requireCapability`

`Actor` is `{ userId: string | null; username: string; name: string; role: string; active: boolean; sessionVersion: number }`.

- [ ] **Step 1: Write the failing test** for `readSession`. An old token payload `admin:1700000000000:sig` (use the real signer) reads as version 0. A v2 payload `v2:admin:3:1700000000000:sig` reads as version 3. A bad signature reads as null.

- [ ] **Step 2: Run it and confirm FAIL.**

- [ ] **Step 3: Implement** session v2, `currentActor` without the OWNER default, `ensureCurrentMembership` limited to the env username, and `requireCapability` rejecting `active: false` or a missing `userId` except the build phase. Password helper accepts both hash layouts and writes the new layout from `hashPassword`.

- [ ] **Step 4: Re-run.** Expected PASS.

- [ ] **Step 5: Commit** `git commit -m "Stop promoting unknown sessions to owner."`

### Task 3: Migration

**Files:**

- Modify: `prisma/schema.prisma`
- Modify: `prisma/migrations/20261203030000_roles_audit_catalog/migration.sql`
- Modify: `scripts/verify-roles-audit.sql`
- Create: `scripts/verify-audit-immutable.sql`
- Modify: `src/lib/tenant.ts`

**Interfaces:**

- Produces: Prisma models `Collection`, `CollectionProduct`, `CatalogDiscount`, `StorefrontSettings`, `DiscountKind`, and the new columns in section 3.

- [ ] **Step 1:** Put the trigger name into a test that reads the migration file (section 9.3). Run it. Expected FAIL if the trigger is not there yet.

- [ ] **Step 2:** Update the schema and the SQL file together so `npx prisma validate` passes.

- [ ] **Step 3:** On a local database only, run section 3.6. Do not use a production URL.

- [ ] **Step 4:** `npx prisma generate`

- [ ] **Step 5: Commit** `git commit -m "Extend the unapplied Phase 5 migration with an append-only audit log."`

### Task 4: Audit writer

**Files:**

- Modify: `src/lib/audit-log.ts`
- Modify: `src/lib/audit.ts`
- Test: `src/__tests__/audit.test.ts`

**Interfaces:**

- Produces: `recordAudit(tx, actor, event)`, `sanitizeAuditPayload`

- [ ] **Step 1:** Write the sanitize and idempotency tests from section 9.3. Run. Expected FAIL on the missing sanitize export.

- [ ] **Step 2:** Implement the writer in section 5.1 and `idempotencyDecision` in section 8.1.

- [ ] **Step 3:** Re-run. Expected PASS.

- [ ] **Step 4: Commit** `git commit -m "Write activity rows with a summary and no secrets."`

### Task 5: Close the leaks

**Files:**

- Create: `src/lib/redact.ts`
- Test: `src/__tests__/projections.test.ts`
- Modify: every action and page named in the capability table in section 4.1
- Modify: `src/components/AppShell.tsx`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/lib/global-search.ts`
- Modify: `src/app/api/search/route.ts`
- Modify: `src/app/invoices/[invoice]/print/page.tsx`
- Modify: `src/app/(app)/sales/page.tsx`
- Modify: `src/app/(app)/sales/[invoice]/page.tsx`
- Modify: `src/app/(app)/sales/[invoice]/InvoiceDetailTabs.tsx`
- Modify: `src/app/(app)/reports/page.tsx`
- Modify: `src/app/(app)/reports/SalesDashboard.tsx`
- Modify: `src/app/(app)/reports/ReportHeader.tsx`
- Modify: `src/lib/sales-report-data.ts`
- Modify: `src/app/(app)/dashboard/page.tsx`
- Modify: `src/app/(app)/inventory/page.tsx`
- Modify: `src/app/(app)/inventory/InventoryTable.tsx`
- Modify: `src/app/(app)/inventory/[sku]/edit/page.tsx`
- Modify: `src/app/(app)/inventory/actions.ts` (`createSku` sets `DRAFT`)

**Interfaces:**

- Consumes: `requireCapability`, `inventoryMode`, `recordAudit`
- Produces: `projectInventory(rows, mode)`, `toClientReport(report)`, `toCatalogProduct(product)`

- [ ] **Step 1:** Write `projections.test.ts` from section 9.2. Run. Expected FAIL.

- [ ] **Step 2:** Implement the projectors and switch every listed caller to `requireCapability` plus the projector. Pass `recordAudit` the transaction client on each write in section 5.2. Where a write is not already inside `$transaction`, wrap the write and the audit in one.

- [ ] **Step 3:** `npx vitest run src/__tests__/projections.test.ts src/__tests__/access.test.ts`

Expected: PASS.

- [ ] **Step 4: Commit** `git commit -m "Hide cost and profit from roles that must not see them."`

### Task 6: Team screen

**Files:**

- Modify: `src/app/(app)/settings/team/page.tsx`
- Modify: `src/app/(app)/settings/team/TeamForms.tsx`
- Modify: `src/app/(app)/settings/team/actions.ts`

**Interfaces:**

- Consumes: `requireCapability("team")`, `hashPassword`, `recordAudit`
- Produces: `addTeamMember` and `setTeamRole` with the rules in section 6.1

- [ ] **Step 1:** Add a pure helper `canDeactivate(actorUserId, membership, activeOwnerCount)` in `src/lib/team-rules.ts` and test it: last owner cannot be deactivated, a sales manager can, an owner cannot demote themselves.

- [ ] **Step 2:** Run the test. Expected FAIL.

- [ ] **Step 3:** Implement the helper and the screen in section 6.1. Use `ConfirmActionForm` for deactivate.

- [ ] **Step 4:** Re-run. Expected PASS.

- [ ] **Step 5: Commit** `git commit -m "Rebuild the team screen around one owner and a one-time password."`

### Task 7: Activity screen

**Files:**

- Modify: `src/app/(app)/activity/page.tsx`
- Create: `src/app/(app)/activity/loading.tsx`
- Create: `src/lib/activity-query.ts`
- Test: `src/__tests__/activity-query.test.ts`

**Interfaces:**

- Produces: `activityWhere({ area, person, day, now, timeZone })` returning a Prisma `where` object, and `formatActivityTime(date)` returning a Colombo string.

- [ ] **Step 1:** Test that area `stock` produces `action: { startsWith: "stock." }`, that a Colombo day `2026-12-03` becomes `gte` `2026-12-02T18:30:00.000Z` and `lt` `2026-12-03T18:30:00.000Z`, and that `formatActivityTime` of that UTC midnight formats as `03 Dec, 00:00` is wrong — midnight UTC is `03 Dec, 05:30`. Assert `05:30`.

- [ ] **Step 2:** Run. Expected FAIL.

- [ ] **Step 3:** Implement the query helper and the screen in section 5.3.

- [ ] **Step 4:** Re-run. Expected PASS.

- [ ] **Step 5: Commit** `git commit -m "Show the activity log in Colombo time with sentences."`

### Task 8: Floor list and catalog edit

**Files:**

- Create: `src/app/(app)/inventory/AvailabilityList.tsx`
- Modify: `src/app/(app)/inventory/page.tsx`
- Modify: `src/app/(app)/inventory/InventoryTable.tsx`
- Modify: `src/app/(app)/inventory/[sku]/edit/page.tsx`
- Modify: `src/app/(app)/inventory/[sku]/edit/EditSkuForm.tsx`

**Interfaces:**

- Consumes: `projectInventory`, `inventoryMode`

- [ ] **Step 1:** The projection tests from Task 5 already cover the DTO. Add a test that floor cards would receive `available` and not `targetPrice` by calling `projectInventory`.

- [ ] **Step 2:** Implement section 6.2 and 6.3. Status control is one button per product, not a checkbox list.

- [ ] **Step 3:** `npx vitest run src/__tests__/projections.test.ts`

- [ ] **Step 4: Commit** `git commit -m "Split inventory into owner, shop, catalog, and floor views."`

### Task 9: Storefront records

**Files:**

- Create: `src/app/(app)/storefront/page.tsx`
- Create: `src/app/(app)/storefront/actions.ts`
- Create: `src/app/(app)/storefront/StorefrontTabs.tsx`
- Create: `src/lib/storefront.ts`
- Test: `src/__tests__/storefront.test.ts`

**Interfaces:**

- Produces: `slugify(name)`, `nextSlug(name, existingSlugs)`, `discountIsValid(input)`, actions `saveCollection`, `saveDiscount`, `saveStorefront`

- [ ] **Step 1:** Test `slugify("Dunk Low")` equals `dunk-low`, `nextSlug("dunk-low", ["dunk-low"])` equals `dunk-low-2`, percent 0 and 101 are invalid, fixed 0 is invalid, end before start is invalid.

- [ ] **Step 2:** Run. Expected FAIL.

- [ ] **Step 3:** Implement the page in section 7. Guard with `storefront`. Audit each save.

- [ ] **Step 4:** Re-run. Expected PASS.

- [ ] **Step 5: Commit** `git commit -m "Let IT manage collections, discounts, and shop info."`

### Task 10: API v1 and keys

**Files:**

- Modify: `src/lib/api-auth.ts`
- Create: `src/lib/api-catalog.ts`
- Modify: `src/app/api/v1/products/route.ts`
- Create: `src/app/api/v1/products/[id]/route.ts`
- Create: `src/app/api/v1/stock/route.ts`
- Create: `src/app/api/v1/collections/route.ts`
- Create: `src/app/api/v1/discounts/route.ts`
- Create: `src/app/api/v1/summary/route.ts`
- Create: `src/app/api/v1/attention/route.ts`
- Create: `src/app/(app)/settings/api-keys/page.tsx`
- Create: `src/app/(app)/settings/api-keys/actions.ts`
- Modify: `docs/openapi-v1.yaml`
- Modify: `docs/api-and-mcp-plan.md`
- Test: extend `src/__tests__/audit.test.ts` and `src/__tests__/projections.test.ts`

**Interfaces:**

- Consumes: `toCatalogProduct`, `idempotencyDecision`, `hashApiKey`
- Produces: `requireApiKey(request, scope)`, `pageResult(rows, limit, offset)`

- [ ] **Step 1:** Test `pageResult` of 3 rows with limit 2 returns `next: 2`, and of 2 rows returns `next: null`. Test prefix length 12. Test `toCatalogProduct` omits cost.

- [ ] **Step 2:** Run. Expected FAIL.

- [ ] **Step 3:** Implement the routes and the key screen in section 8. `summary` and `attention` call the existing report helpers and then pick the fields in the table. They must not spread the whole report into `Response.json`.

- [ ] **Step 4:** Re-run the unit tests. Expected PASS.

- [ ] **Step 5: Commit** `git commit -m "Expose a scoped catalog and shop-summary API."`

### Task 11: Docs and the manual pass

**Files:**

- Modify: `docs/ROADMAP.md` Phase 5 paragraph so it matches section 2 and section 8. Keep the sentence that this migration must be applied before deploy, and that this agent did not apply it.
- Modify: `docs/ARCHITECTURE.md` only where it still says roles are `OWNER`, `MANAGER`, and `STAFF` with no enforcement. One short paragraph. Do not rewrite the document.

- [ ] **Step 1:** `npx vitest run`

Expected: PASS.

- [ ] **Step 2:** `npm run build`

Expected: PASS. If Prisma generation was skipped, run `npx prisma generate` against the local schema first.

- [ ] **Step 3:** Run the manual list in section 9.4 on a local database. Fix any leak before finishing.

- [ ] **Step 4: Commit** `git commit -m "Document Phase 5 roles, activity, and the v1 API."`

---

## 11. Acceptance

The phase is done when all of these are true:

- The owner signs in with the env password and still reaches the dashboard, with cost and profit visible.
- A sales manager completes a sale and a payment and cannot find a cost, a margin, a gross profit, an expense, or a supplier payment in the HTML or the flight payload.
- A marketing user sees on-hand quantities and cannot open a sale, a print invoice, an edit page, or a report.
- An IT user can mark a product Draft, add a collection, and save a discount, and cannot see a unit cost.
- Deactivating a person ends their current cookie.
- The last owner cannot be deactivated.
- A stock count writes one `AuditLog` row in the same transaction, the Stock pill shows its summary in Colombo time, and a local `UPDATE` of that row is rejected by the trigger.
- `GET /api/v1/products` with `catalog:read` returns sell prices and available quantity and no cost keys. `GET /api/v1/summary` without `reports:read` returns 403. Without a key, list routes return 401.
- `npm run test` and `npm run build` pass.
- Production was not migrated.

---

## 12. Questions for the owner

The build does not wait on these. The default is already in the plan. Say if you want the other option.

1. **Marketing and the sell price.** The plan hides the sell price from marketing and shows only what is on the shelf. If marketing should see the customer price when they post a story, say so and Task 8 adds `targetPrice` to the floor card.
2. **Sales manager voids and refunds.** The plan lets them void an invoice and record a refund, because that is part of selling, and hides the cost of the goods. If only you should void or refund, say so and those two actions move to `profit` or a new owner-only capability.
3. **Sales manager stock counts.** The plan lets them set the counted quantity. They still cannot see what the unit cost. If counts are yours alone, move `setStockCount` to owner-only.
4. **The shared password.** The plan keeps `AUTH_USERNAME` / `AUTH_PASSWORD` as your login. Staff use their own passwords. If you want the shared password turned off as soon as your user has a password hash, say so.
5. **New products start as Draft.** They can be sold in the shop immediately, and they stay off the future storefront until someone marks them Active. If new products should start Active, `createSku` should stop setting `DRAFT`.
6. **Discounts.** The plan stores storefront discounts and does not change the discount you type on an invoice. If a discount code should also work on the in-shop sale screen, that is a later phase, not this one.
7. **Who sees Activity.** The plan is owner-only. If the sales manager should see stock and payment lines, and still not cost lines, say so.

---

## 13. Spec self-check

- Roles, audit, Active/Draft, and `/api/v1` each have a task.
- Collections and discounts are in Task 9 because they do not affect invoices. Order creation and a live MCP process are named as out of scope in section 8.4.
- `recordAudit`, `inventoryMode`, `projectInventory`, and the capability names are the same in Tasks 1, 4, 5, 7, and 8.
- The migration is one unapplied file. The verify queries are written out.
- No production command is an acceptance step.
