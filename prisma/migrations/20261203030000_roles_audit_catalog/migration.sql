-- Phase 5 roles, audit log, product status, API keys, and storefront records.
--
-- Additive. Existing owner memberships are not changed.
-- Products that are still sellable (active = true) become ACTIVE.
-- Archived products (active = false) become DRAFT so they stay off a future storefront.
-- New products created after this migration start as DRAFT in the app.
-- Run in one transaction:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 --single-transaction \
--     -f prisma/migrations/20261203030000_roles_audit_catalog/migration.sql
--
-- Then:
--
--   npx prisma migrate resolve --applied 20261203030000_roles_audit_catalog
--
-- Reverse steps are commented at the bottom. They do not delete sales, stock, or people.
-- PostgreSQL cannot remove a value from MembershipRole, so the new role names stay
-- if this is reversed. That does not change existing memberships.
-- Do not use the new MembershipRole values in this script.

ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'SALES_MANAGER';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'MARKETING';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'IT_EXECUTIVE';

ALTER TABLE "AppUser" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "AppUser" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AppUser" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Membership" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

CREATE TYPE "ProductStatus" AS ENUM ('ACTIVE', 'DRAFT');
ALTER TABLE "Product" ADD COLUMN "status" "ProductStatus" NOT NULL DEFAULT 'ACTIVE';
UPDATE "Product" SET "status" = 'DRAFT' WHERE "active" = false;

CREATE INDEX "Product_businessId_status_idx" ON "Product"("businessId", "status");

ALTER TABLE "Invoice" ADD COLUMN "discountCode" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "catalogDiscountId" TEXT;

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AuditLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "AppUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AuditLog_businessId_createdAt_idx" ON "AuditLog"("businessId", "createdAt");
CREATE INDEX "AuditLog_businessId_entityType_idx" ON "AuditLog"("businessId", "entityType");
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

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

CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByUserId" TEXT,
    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ApiKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ApiKey_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "AppUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX "ApiKey_businessId_idx" ON "ApiKey"("businessId");
CREATE INDEX "ApiKey_prefix_idx" ON "ApiKey"("prefix");
CREATE INDEX "ApiKey_createdByUserId_idx" ON "ApiKey"("createdByUserId");

CREATE TABLE "IdempotencyKey" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "responseCode" INTEGER,
    "response" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "IdempotencyKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "IdempotencyKey_businessId_key_key" ON "IdempotencyKey"("businessId", "key");
CREATE INDEX "IdempotencyKey_businessId_idx" ON "IdempotencyKey"("businessId");

CREATE TABLE "Collection" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Collection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Collection_businessId_slug_key" ON "Collection"("businessId", "slug");
CREATE INDEX "Collection_businessId_position_idx" ON "Collection"("businessId", "position");

CREATE TABLE "CollectionProduct" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CollectionProduct_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CollectionProduct_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CollectionProduct_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CollectionProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CollectionProduct_collectionId_productId_key" ON "CollectionProduct"("collectionId", "productId");
CREATE INDEX "CollectionProduct_businessId_idx" ON "CollectionProduct"("businessId");
CREATE INDEX "CollectionProduct_productId_idx" ON "CollectionProduct"("productId");

CREATE TYPE "DiscountKind" AS ENUM ('PERCENT', 'FIXED_LKR');

CREATE TABLE "CatalogDiscount" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "kind" "DiscountKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "collectionId" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CatalogDiscount_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CatalogDiscount_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CatalogDiscount_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CatalogDiscount_amount_check" CHECK (
      ("kind" = 'PERCENT' AND "amount" BETWEEN 1 AND 100)
      OR ("kind" = 'FIXED_LKR' AND "amount" >= 1)
    )
);
CREATE INDEX "CatalogDiscount_businessId_active_idx" ON "CatalogDiscount"("businessId", "active");
CREATE INDEX "CatalogDiscount_collectionId_idx" ON "CatalogDiscount"("collectionId");
CREATE UNIQUE INDEX "CatalogDiscount_businessId_code_key"
  ON "CatalogDiscount" ("businessId", "code")
  WHERE "code" IS NOT NULL;

ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_catalogDiscountId_fkey"
  FOREIGN KEY ("catalogDiscountId") REFERENCES "CatalogDiscount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Invoice_catalogDiscountId_idx" ON "Invoice"("catalogDiscountId");

CREATE TABLE "StorefrontSettings" (
    "businessId" TEXT NOT NULL,
    "publicName" TEXT NOT NULL,
    "announcement" TEXT,
    "instagramHandle" TEXT,
    "whatsappPhone" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StorefrontSettings_pkey" PRIMARY KEY ("businessId"),
    CONSTRAINT "StorefrontSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
      'AuditLog', 'ApiKey', 'IdempotencyKey',
      'Collection', 'CollectionProduct', 'CatalogDiscount', 'StorefrontSettings'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation ON %I FOR ALL USING ("businessId" = current_setting(''app.business_id'', true)) WITH CHECK ("businessId" = current_setting(''app.business_id'', true))',
            tbl
        );
        EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', tbl);
    END LOOP;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE "AuditLog" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "ApiKey" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "IdempotencyKey" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "Collection" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "CollectionProduct" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "CatalogDiscount" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "StorefrontSettings" FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE "AuditLog" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "ApiKey" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "IdempotencyKey" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "Collection" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "CollectionProduct" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "CatalogDiscount" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "StorefrontSettings" FROM authenticated';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- REVERSE. Take a backup first. New role names cannot be removed from the enum.
--
-- ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_catalogDiscountId_fkey";
-- DROP INDEX IF EXISTS "Invoice_catalogDiscountId_idx";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "catalogDiscountId";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "discountCode";
-- DROP TABLE IF EXISTS "StorefrontSettings";
-- DROP TABLE IF EXISTS "CatalogDiscount";
-- DROP TYPE IF EXISTS "DiscountKind";
-- DROP TABLE IF EXISTS "CollectionProduct";
-- DROP TABLE IF EXISTS "Collection";
-- DROP TRIGGER IF EXISTS audit_log_no_update ON "AuditLog";
-- DROP FUNCTION IF EXISTS audit_log_immutable();
-- DROP TABLE IF EXISTS "IdempotencyKey";
-- DROP TABLE IF EXISTS "ApiKey";
-- DROP TABLE IF EXISTS "AuditLog";
-- DROP INDEX IF EXISTS "Product_businessId_status_idx";
-- ALTER TABLE "Product" DROP COLUMN IF EXISTS "status";
-- DROP TYPE IF EXISTS "ProductStatus";
-- ALTER TABLE "Membership" DROP COLUMN IF EXISTS "active";
-- ALTER TABLE "AppUser" DROP COLUMN IF EXISTS "sessionVersion";
-- ALTER TABLE "AppUser" DROP COLUMN IF EXISTS "active";
-- ALTER TABLE "AppUser" DROP COLUMN IF EXISTS "passwordHash";
-- ---------------------------------------------------------------------------
