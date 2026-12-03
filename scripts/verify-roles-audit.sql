-- Phase 5 checks. Expect zero rows.
--
--   psql "$DIRECT_URL" -f scripts/verify-roles-audit.sql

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
