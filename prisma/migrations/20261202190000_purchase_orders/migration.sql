-- Phase 3 purchase orders and delivery details.
--
-- Additive. Existing sales, stock, and pre-orders are not rewritten.
-- Run in one transaction:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 --single-transaction \
--     -f prisma/migrations/20261202190000_purchase_orders/migration.sql
--
-- Then:
--
--   npx prisma migrate resolve --applied 20261202190000_purchase_orders
--
-- Reverse steps are commented at the bottom. They drop the new tables and
-- columns. They do not delete products, invoices, payments, or stock-ins.

CREATE TYPE "PurchaseOrderStatus" AS ENUM (
    'DRAFT',
    'ORDERED',
    'PARTLY_RECEIVED',
    'RECEIVED',
    'CANCELLED'
);

CREATE TYPE "SupplierPaymentMethod" AS ENUM ('BANK', 'CASH', 'CARD');

CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "expectedArrival" TIMESTAMP(3),
    "orderedAt" TIMESTAMP(3),
    "shippingCost" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PurchaseOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PurchaseOrder_businessId_poNumber_key" ON "PurchaseOrder"("businessId", "poNumber");
CREATE INDEX "PurchaseOrder_businessId_idx" ON "PurchaseOrder"("businessId");
CREATE INDEX "PurchaseOrder_supplierId_idx" ON "PurchaseOrder"("supplierId");
CREATE INDEX "PurchaseOrder_status_idx" ON "PurchaseOrder"("status");
CREATE INDEX "PurchaseOrder_expectedArrival_idx" ON "PurchaseOrder"("expectedArrival");

CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "qtyReceived" INTEGER NOT NULL DEFAULT 0,
    "unitCost" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PurchaseOrderLine_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrderLine_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrderLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "Variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "PurchaseOrderLine_businessId_idx" ON "PurchaseOrderLine"("businessId");
CREATE INDEX "PurchaseOrderLine_purchaseOrderId_idx" ON "PurchaseOrderLine"("purchaseOrderId");
CREATE INDEX "PurchaseOrderLine_variantId_idx" ON "PurchaseOrderLine"("variantId");

CREATE TABLE "SupplierPayment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" "SupplierPaymentMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "reference" TEXT,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupplierPayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SupplierPayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupplierPayment_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SupplierPayment_businessId_idx" ON "SupplierPayment"("businessId");
CREATE INDEX "SupplierPayment_purchaseOrderId_idx" ON "SupplierPayment"("purchaseOrderId");
CREATE INDEX "SupplierPayment_date_idx" ON "SupplierPayment"("date");

ALTER TABLE "StockIn" ADD COLUMN "purchaseOrderLineId" TEXT;
ALTER TABLE "StockIn"
    ADD CONSTRAINT "StockIn_purchaseOrderLineId_fkey"
    FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "StockIn_purchaseOrderLineId_idx" ON "StockIn"("purchaseOrderLineId");

ALTER TABLE "Invoice" ADD COLUMN "courier" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "trackingNumber" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "dispatchedAt" TIMESTAMP(3);
ALTER TABLE "Invoice" ADD COLUMN "deliveredAt" TIMESTAMP(3);

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['PurchaseOrder', 'PurchaseOrderLine', 'SupplierPayment']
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
        EXECUTE 'REVOKE ALL ON TABLE "PurchaseOrder" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "PurchaseOrderLine" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "SupplierPayment" FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE "PurchaseOrder" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "PurchaseOrderLine" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "SupplierPayment" FROM authenticated';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- REVERSE. Take a backup first. This does not delete sales or stock-ins.
--
-- ALTER TABLE "StockIn" DROP CONSTRAINT IF EXISTS "StockIn_purchaseOrderLineId_fkey";
-- DROP INDEX IF EXISTS "StockIn_purchaseOrderLineId_idx";
-- ALTER TABLE "StockIn" DROP COLUMN IF EXISTS "purchaseOrderLineId";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "courier";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "trackingNumber";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "dispatchedAt";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "deliveredAt";
-- DROP TABLE IF EXISTS "SupplierPayment";
-- DROP TABLE IF EXISTS "PurchaseOrderLine";
-- DROP TABLE IF EXISTS "PurchaseOrder";
-- DROP TYPE IF EXISTS "SupplierPaymentMethod";
-- DROP TYPE IF EXISTS "PurchaseOrderStatus";
-- ---------------------------------------------------------------------------
