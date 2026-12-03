-- Phase 5 roles, audit log, product status, and API keys.
--
-- Additive. Existing owner memberships are not changed.
-- Products that are still sellable (active = true) become ACTIVE.
-- Archived products (active = false) become DRAFT so they stay off a future storefront.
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

ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'SALES_MANAGER';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'MARKETING';
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'IT_EXECUTIVE';

ALTER TABLE "AppUser" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "AppUser" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Membership" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

CREATE TYPE "ProductStatus" AS ENUM ('ACTIVE', 'DRAFT');
ALTER TABLE "Product" ADD COLUMN "status" "ProductStatus" NOT NULL DEFAULT 'ACTIVE';
UPDATE "Product" SET "status" = 'DRAFT' WHERE "active" = false;

CREATE INDEX "Product_businessId_status_idx" ON "Product"("businessId", "status");

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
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
    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ApiKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX "ApiKey_businessId_idx" ON "ApiKey"("businessId");
CREATE INDEX "ApiKey_prefix_idx" ON "ApiKey"("prefix");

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

DO $$
DECLARE
    tbl text;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['AuditLog', 'ApiKey', 'IdempotencyKey']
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
        EXECUTE 'REVOKE ALL ON TABLE "AuditLog" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "ApiKey" FROM anon';
        EXECUTE 'REVOKE ALL ON TABLE "IdempotencyKey" FROM anon';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE "AuditLog" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "ApiKey" FROM authenticated';
        EXECUTE 'REVOKE ALL ON TABLE "IdempotencyKey" FROM authenticated';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- REVERSE. Take a backup first. New role names cannot be removed from the enum.
--
-- DROP TABLE IF EXISTS "IdempotencyKey";
-- DROP TABLE IF EXISTS "ApiKey";
-- DROP TABLE IF EXISTS "AuditLog";
-- DROP INDEX IF EXISTS "Product_businessId_status_idx";
-- ALTER TABLE "Product" DROP COLUMN IF EXISTS "status";
-- DROP TYPE IF EXISTS "ProductStatus";
-- ALTER TABLE "Membership" DROP COLUMN IF EXISTS "active";
-- ALTER TABLE "AppUser" DROP COLUMN IF EXISTS "active";
-- ALTER TABLE "AppUser" DROP COLUMN IF EXISTS "passwordHash";
-- ---------------------------------------------------------------------------
