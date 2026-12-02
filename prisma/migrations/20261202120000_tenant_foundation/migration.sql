-- Tenant foundation for Nitro Labs.
--
-- Additive only. Every existing product, sale, payment, stock row, and expense
-- is kept and attached to the Nitro Labs business (id biz_nitro_labs).
-- Nothing in this file deletes or rewrites shop history.
--
-- Apply this file to the production database BEFORE deploying the app version
-- that expects these columns. Do not rely on `prisma db push` alone: that will
-- not insert the Nitro Labs business row.
--
-- Suggested apply (review the SQL, then run it in a transaction against the
-- direct Supabase connection, not the pooler):
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/migrations/20261202120000_tenant_foundation/migration.sql
--
-- This history is not yet recorded in `_prisma_migrations` (see docs/ROADMAP.md).
-- After a successful apply, mark it applied without re-running it:
--
--   npx prisma migrate resolve --applied 20261202120000_tenant_foundation
--
-- A reverse script is at the bottom of this file, commented out.

-- ---------------------------------------------------------------------------
-- Business, users, memberships
-- ---------------------------------------------------------------------------

CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'LKR',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Colombo',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");

INSERT INTO "Business" ("id", "slug", "name", "currency", "timezone", "createdAt", "updatedAt")
VALUES (
    'biz_nitro_labs',
    'nitro-labs',
    'Nitro Labs',
    'LKR',
    'Asia/Colombo',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
);

CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'MANAGER', 'STAFF');

CREATE TABLE "AppUser" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppUser_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AppUser_username_key" ON "AppUser"("username");
CREATE UNIQUE INDEX "AppUser_email_key" ON "AppUser"("email");

CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'STAFF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Membership_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Membership_businessId_userId_key" ON "Membership"("businessId", "userId");
CREATE INDEX "Membership_businessId_idx" ON "Membership"("businessId");
CREATE INDEX "Membership_userId_idx" ON "Membership"("userId");

-- The signed-in username is not known at migration time. The app creates the
-- owner membership on the first request after this migration (see src/lib/actor.ts).

-- ---------------------------------------------------------------------------
-- businessId on existing shop tables. DEFAULT backfills every current row.
-- The default is a bridge so a missed write still lands on Nitro Labs.
-- Drop it in the phase that onboards a second business (docs/ROADMAP.md).
-- ---------------------------------------------------------------------------

ALTER TABLE "Product" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Product_businessId_idx" ON "Product"("businessId");

ALTER TABLE "Variant" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Variant" ADD CONSTRAINT "Variant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Variant_businessId_idx" ON "Variant"("businessId");

ALTER TABLE "Customer" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Customer_businessId_idx" ON "Customer"("businessId");

ALTER TABLE "Invoice" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Invoice_businessId_idx" ON "Invoice"("businessId");

ALTER TABLE "InvoiceItem" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "InvoiceItem_businessId_idx" ON "InvoiceItem"("businessId");

ALTER TABLE "Payment" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Payment_businessId_idx" ON "Payment"("businessId");

ALTER TABLE "ReturnRecord" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "ReturnRecord" ADD CONSTRAINT "ReturnRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ReturnRecord_businessId_idx" ON "ReturnRecord"("businessId");

ALTER TABLE "ReturnItem" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "ReturnItem" ADD CONSTRAINT "ReturnItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ReturnItem_businessId_idx" ON "ReturnItem"("businessId");

ALTER TABLE "ExchangeItem" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "ExchangeItem" ADD CONSTRAINT "ExchangeItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ExchangeItem_businessId_idx" ON "ExchangeItem"("businessId");

ALTER TABLE "StockIn" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "StockIn" ADD CONSTRAINT "StockIn_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "StockIn_businessId_idx" ON "StockIn"("businessId");

ALTER TABLE "Supplier" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Supplier_businessId_idx" ON "Supplier"("businessId");

ALTER TABLE "StockAdjustment" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "StockAdjustment" ADD CONSTRAINT "StockAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "StockAdjustment_businessId_idx" ON "StockAdjustment"("businessId");

ALTER TABLE "Expense" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Expense_businessId_idx" ON "Expense"("businessId");

-- Counter's primary key becomes (businessId, key). Existing keys are kept.
ALTER TABLE "Counter" ADD COLUMN "businessId" TEXT NOT NULL DEFAULT 'biz_nitro_labs';

DO $$
DECLARE
  pk_name text;
BEGIN
  SELECT con.conname INTO pk_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE rel.relname = 'Counter'
    AND nsp.nspname = 'public'
    AND con.contype = 'p';

  IF pk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE "Counter" DROP CONSTRAINT %I', pk_name);
  END IF;
END $$;

ALTER TABLE "Counter" ADD CONSTRAINT "Counter_pkey" PRIMARY KEY ("businessId", "key");
ALTER TABLE "Counter" ADD CONSTRAINT "Counter_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Payments are no longer hard-deleted. Existing rows stay active (voidedAt null).
ALTER TABLE "Payment" ADD COLUMN "voidedAt" TIMESTAMP(3);

-- ---------------------------------------------------------------------------
-- REVERSE — do not run unless you are deliberately removing tenant columns.
-- Shop rows are not deleted by the forward migration, and this reverse keeps
-- them too. It only drops the new tables and columns. Take a Supabase backup
-- first. Run the statements in this order:
--
-- ALTER TABLE "Payment" DROP COLUMN IF EXISTS "voidedAt";
-- ALTER TABLE "Counter" DROP CONSTRAINT IF EXISTS "Counter_businessId_fkey";
-- ALTER TABLE "Counter" DROP CONSTRAINT IF EXISTS "Counter_pkey";
-- ALTER TABLE "Counter" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Counter" ADD CONSTRAINT "Counter_pkey" PRIMARY KEY ("key");
-- ALTER TABLE "Expense" DROP CONSTRAINT IF EXISTS "Expense_businessId_fkey";
-- ALTER TABLE "Expense" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "StockAdjustment" DROP CONSTRAINT IF EXISTS "StockAdjustment_businessId_fkey";
-- ALTER TABLE "StockAdjustment" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Supplier" DROP CONSTRAINT IF EXISTS "Supplier_businessId_fkey";
-- ALTER TABLE "Supplier" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "StockIn" DROP CONSTRAINT IF EXISTS "StockIn_businessId_fkey";
-- ALTER TABLE "StockIn" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "ExchangeItem" DROP CONSTRAINT IF EXISTS "ExchangeItem_businessId_fkey";
-- ALTER TABLE "ExchangeItem" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "ReturnItem" DROP CONSTRAINT IF EXISTS "ReturnItem_businessId_fkey";
-- ALTER TABLE "ReturnItem" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "ReturnRecord" DROP CONSTRAINT IF EXISTS "ReturnRecord_businessId_fkey";
-- ALTER TABLE "ReturnRecord" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_businessId_fkey";
-- ALTER TABLE "Payment" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "InvoiceItem" DROP CONSTRAINT IF EXISTS "InvoiceItem_businessId_fkey";
-- ALTER TABLE "InvoiceItem" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_businessId_fkey";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Customer" DROP CONSTRAINT IF EXISTS "Customer_businessId_fkey";
-- ALTER TABLE "Customer" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Variant" DROP CONSTRAINT IF EXISTS "Variant_businessId_fkey";
-- ALTER TABLE "Variant" DROP COLUMN IF EXISTS "businessId";
-- ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "Product_businessId_fkey";
-- ALTER TABLE "Product" DROP COLUMN IF EXISTS "businessId";
-- DROP TABLE IF EXISTS "Membership";
-- DROP TABLE IF EXISTS "AppUser";
-- DROP TABLE IF EXISTS "Business";
-- DROP TYPE IF EXISTS "MembershipRole";
-- ---------------------------------------------------------------------------
