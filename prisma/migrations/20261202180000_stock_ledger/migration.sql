-- Phase 2 stock ledger.
--
-- Additive. Existing products, sales, payments, stock-ins, and adjustments stay.
-- On-hand after this file matches the previous formula for every variant:
--   stock-ins + adjustments − issued invoice lines.
-- Pre-orders already saved stay as those issued sales. New pre-orders reserve
-- incoming stock and do not reduce on-hand.
--
-- Run the whole file in ONE transaction:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 --single-transaction \
--     -f prisma/migrations/20261202180000_stock_ledger/migration.sql
--
-- Then record it without running it again:
--
--   npx prisma migrate resolve --applied 20261202180000_stock_ledger
--
-- Do not use prisma db push. A reverse script is commented at the bottom.
-- If the final check fails, the transaction rolls back and no ledger is kept.

-- ---------------------------------------------------------------------------
-- Location. Nitro Labs gets the shop on Galle Road. The app does not ask
-- the owner to pick a location.
-- ---------------------------------------------------------------------------

CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Location_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Location_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Location_businessId_name_key" ON "Location"("businessId", "name");
CREATE INDEX "Location_businessId_idx" ON "Location"("businessId");

INSERT INTO "Location" ("id", "businessId", "name", "address", "isDefault", "active", "createdAt", "updatedAt")
SELECT
    'loc_' || b."id",
    b."id",
    'Shop',
    CASE
        WHEN b."slug" = 'nitro-labs' THEN 'Nitro Labs Store, 190 Galle Road'
        ELSE NULL
    END,
    true,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Business" b;

-- ---------------------------------------------------------------------------
-- Ledger
-- ---------------------------------------------------------------------------

CREATE TYPE "StockMovementType" AS ENUM (
    'RECEIPT',
    'SALE',
    'RETURN',
    'ADJUSTMENT',
    'RESERVATION',
    'RELEASE'
);

CREATE TABLE "InventoryMovement" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "qtyDelta" INTEGER NOT NULL DEFAULT 0,
    "reservedDelta" INTEGER NOT NULL DEFAULT 0,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stockInId" TEXT,
    "stockAdjustmentId" TEXT,
    "invoiceItemId" TEXT,
    "returnItemId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InventoryMovement_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_stockInId_fkey" FOREIGN KEY ("stockInId") REFERENCES "StockIn"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_stockAdjustmentId_fkey" FOREIGN KEY ("stockAdjustmentId") REFERENCES "StockAdjustment"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_invoiceItemId_fkey" FOREIGN KEY ("invoiceItemId") REFERENCES "InvoiceItem"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InventoryMovement_returnItemId_fkey" FOREIGN KEY ("returnItemId") REFERENCES "ReturnItem"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "InventoryMovement_businessId_variantId_idx" ON "InventoryMovement"("businessId", "variantId");
CREATE INDEX "InventoryMovement_variantId_idx" ON "InventoryMovement"("variantId");
CREATE INDEX "InventoryMovement_invoiceItemId_idx" ON "InventoryMovement"("invoiceItemId");
CREATE INDEX "InventoryMovement_occurredAt_idx" ON "InventoryMovement"("occurredAt");

INSERT INTO "InventoryMovement" (
    "id", "businessId", "locationId", "variantId", "type",
    "qtyDelta", "reservedDelta", "occurredAt", "stockInId", "note", "createdAt"
)
SELECT
    'mov_in_' || s."id",
    s."businessId",
    l."id",
    s."variantId",
    'RECEIPT',
    s."qty",
    0,
    s."receivedDate",
    s."id",
    'Backfill from stock-in',
    CURRENT_TIMESTAMP
FROM "StockIn" s
JOIN "Location" l ON l."businessId" = s."businessId" AND l."isDefault" = true;

INSERT INTO "InventoryMovement" (
    "id", "businessId", "locationId", "variantId", "type",
    "qtyDelta", "reservedDelta", "occurredAt", "stockAdjustmentId", "note", "createdAt"
)
SELECT
    'mov_adj_' || a."id",
    a."businessId",
    l."id",
    a."variantId",
    'ADJUSTMENT',
    a."qtyDelta",
    0,
    a."date",
    a."id",
    'Backfill from adjustment',
    CURRENT_TIMESTAMP
FROM "StockAdjustment" a
JOIN "Location" l ON l."businessId" = a."businessId" AND l."isDefault" = true;

INSERT INTO "InventoryMovement" (
    "id", "businessId", "locationId", "variantId", "type",
    "qtyDelta", "reservedDelta", "occurredAt", "invoiceItemId", "note", "createdAt"
)
SELECT
    'mov_sale_' || ii."id",
    ii."businessId",
    l."id",
    ii."variantId",
    'SALE',
    -ii."qty",
    0,
    i."issuedDate",
    ii."id",
    'Backfill from issued sale',
    CURRENT_TIMESTAMP
FROM "InvoiceItem" ii
JOIN "Invoice" i ON i."id" = ii."invoiceId"
JOIN "Location" l ON l."businessId" = ii."businessId" AND l."isDefault" = true
WHERE i."status" = 'ISSUED';

DO $$
DECLARE
    mismatches integer;
BEGIN
    SELECT count(*) INTO mismatches
    FROM (
        SELECT v."id"
        FROM "Variant" v
        LEFT JOIN (
            SELECT "variantId", COALESCE(SUM("qtyDelta"), 0) AS on_hand
            FROM "InventoryMovement"
            GROUP BY "variantId"
        ) ledger ON ledger."variantId" = v."id"
        WHERE (
            COALESCE((SELECT SUM(s."qty") FROM "StockIn" s WHERE s."variantId" = v."id"), 0)
            + COALESCE((SELECT SUM(a."qtyDelta") FROM "StockAdjustment" a WHERE a."variantId" = v."id"), 0)
            - COALESCE((
                SELECT SUM(ii."qty")
                FROM "InvoiceItem" ii
                JOIN "Invoice" i ON i."id" = ii."invoiceId"
                WHERE ii."variantId" = v."id" AND i."status" = 'ISSUED'
            ), 0)
        ) IS DISTINCT FROM COALESCE(ledger.on_hand, 0)
    ) bad;
    IF mismatches > 0 THEN
        RAISE EXCEPTION 'Stock ledger backfill does not match on-hand for % variants', mismatches;
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Delivery stage. Existing pre-orders start at Awaiting shipment.
-- Older in-stock sales are marked Delivered so they do not flood the queue.
-- ---------------------------------------------------------------------------

CREATE TYPE "FulfillmentStatus" AS ENUM (
    'AWAITING_SHIPMENT',
    'PREPARING',
    'DISPATCHED',
    'DELIVERED'
);

ALTER TABLE "Invoice" ADD COLUMN "fulfillmentStatus" "FulfillmentStatus" NOT NULL DEFAULT 'DELIVERED';
UPDATE "Invoice"
SET "fulfillmentStatus" = 'AWAITING_SHIPMENT'
WHERE "isPreOrder" = true AND "status" = 'ISSUED';
CREATE INDEX "Invoice_fulfillmentStatus_idx" ON "Invoice"("fulfillmentStatus");

-- ---------------------------------------------------------------------------
-- Per-business uniqueness. Customers may share a name. Phone and Instagram
-- identify them. A duplicate phone or handle on an older row is kept; later
-- duplicates are cleared and the value is copied into notes.
-- ---------------------------------------------------------------------------

UPDATE "Customer" SET "phone" = NULL WHERE "phone" IS NOT NULL AND btrim("phone") = '';
UPDATE "Customer"
SET "instagramHandle" = NULL
WHERE "instagramHandle" IS NOT NULL AND btrim("instagramHandle") = '';

UPDATE "Customer"
SET "instagramHandle" = lower(regexp_replace(btrim("instagramHandle"), '^@+', ''))
WHERE "instagramHandle" IS NOT NULL;

WITH ranked AS (
    SELECT
        "id",
        row_number() OVER (PARTITION BY "businessId", "phone" ORDER BY "createdAt", "id") AS n
    FROM "Customer"
    WHERE "phone" IS NOT NULL
)
UPDATE "Customer" c
SET
    "notes" = concat_ws(E'\n', c."notes", 'Phone kept on an older customer during identity migration: ' || c."phone"),
    "phone" = NULL
FROM ranked r
WHERE c."id" = r."id" AND r.n > 1;

WITH ranked AS (
    SELECT
        "id",
        row_number() OVER (PARTITION BY "businessId", "instagramHandle" ORDER BY "createdAt", "id") AS n
    FROM "Customer"
    WHERE "instagramHandle" IS NOT NULL
)
UPDATE "Customer" c
SET
    "notes" = concat_ws(E'\n', c."notes", 'Instagram kept on an older customer during identity migration: @' || c."instagramHandle"),
    "instagramHandle" = NULL
FROM ranked r
WHERE c."id" = r."id" AND r.n > 1;

ALTER TABLE "Variant" DROP CONSTRAINT IF EXISTS "Variant_sku_key";
CREATE UNIQUE INDEX "Variant_businessId_sku_key" ON "Variant"("businessId", "sku");

ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_invoiceNo_key";
CREATE UNIQUE INDEX "Invoice_businessId_invoiceNo_key" ON "Invoice"("businessId", "invoiceNo");

ALTER TABLE "Supplier" DROP CONSTRAINT IF EXISTS "Supplier_name_key";
CREATE UNIQUE INDEX "Supplier_businessId_name_key" ON "Supplier"("businessId", "name");

ALTER TABLE "Customer" DROP CONSTRAINT IF EXISTS "Customer_name_key";
CREATE UNIQUE INDEX "Customer_businessId_phone_key" ON "Customer"("businessId", "phone");
CREATE UNIQUE INDEX "Customer_businessId_instagramHandle_key" ON "Customer"("businessId", "instagramHandle");
CREATE INDEX IF NOT EXISTS "Customer_name_idx" ON "Customer"("name");

-- ---------------------------------------------------------------------------
-- Drop the Nitro Labs column default. Writes must set businessId themselves.
-- ---------------------------------------------------------------------------

ALTER TABLE "Product" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Variant" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Customer" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Invoice" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "InvoiceItem" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Payment" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "StockIn" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Supplier" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "StockAdjustment" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Expense" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "ReturnRecord" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "ReturnItem" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "ExchangeItem" ALTER COLUMN "businessId" DROP DEFAULT;
ALTER TABLE "Counter" ALTER COLUMN "businessId" DROP DEFAULT;

-- ---------------------------------------------------------------------------
-- Row security. The table owner (the Prisma connection) bypasses RLS unless
-- FORCE is set. anon/authenticated see a row only when app.business_id matches.
-- Business, AppUser, and Membership are left as production already configured them.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'Product', 'Variant', 'Customer', 'Invoice', 'InvoiceItem', 'Payment',
        'StockIn', 'Supplier', 'StockAdjustment', 'Expense', 'ReturnRecord',
        'ReturnItem', 'ExchangeItem', 'Counter', 'Location', 'InventoryMovement'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation ON %I FOR ALL USING ("businessId" = current_setting(''app.business_id'', true)) WITH CHECK ("businessId" = current_setting(''app.business_id'', true))',
            tbl
        );
    END LOOP;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE "Location" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "InventoryMovement" FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE "Location" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "InventoryMovement" FROM authenticated';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- REVERSE. Take a backup first. This drops the ledger and restores global
-- uniqueness. It does not delete products, invoices, payments, or stock-ins.
--
-- DROP POLICY IF EXISTS tenant_isolation ON "InventoryMovement";
-- DROP POLICY IF EXISTS tenant_isolation ON "Location";
-- -- repeat DROP POLICY tenant_isolation for each shop table listed above
-- ALTER TABLE "InventoryMovement" DISABLE ROW LEVEL SECURITY;
-- ALTER TABLE "Location" DISABLE ROW LEVEL SECURITY;
-- DROP TABLE "InventoryMovement";
-- DROP TABLE "Location";
-- DROP TYPE "StockMovementType";
-- ALTER TABLE "Invoice" DROP COLUMN "fulfillmentStatus";
-- DROP TYPE "FulfillmentStatus";
-- DROP INDEX "Variant_businessId_sku_key";
-- ALTER TABLE "Variant" ADD CONSTRAINT "Variant_sku_key" UNIQUE ("sku");
-- DROP INDEX "Invoice_businessId_invoiceNo_key";
-- ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_invoiceNo_key" UNIQUE ("invoiceNo");
-- DROP INDEX "Supplier_businessId_name_key";
-- ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_name_key" UNIQUE ("name");
-- DROP INDEX "Customer_businessId_phone_key";
-- DROP INDEX "Customer_businessId_instagramHandle_key";
-- ALTER TABLE "Customer" ADD CONSTRAINT "Customer_name_key" UNIQUE ("name");
-- ALTER TABLE "Product" ALTER COLUMN "businessId" SET DEFAULT 'biz_nitro_labs';
-- -- repeat SET DEFAULT for every shop table
-- ---------------------------------------------------------------------------
