-- Phase 5 checks. Expect zero rows.
--
--   psql "$DIRECT_URL" -f scripts/verify-roles-audit.sql

SELECT 'missing product status'
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_name = 'Product' AND column_name = 'status'
);

SELECT p."id"
FROM "Product" p
WHERE p."status" IS NULL;

SELECT a."id"
FROM "AuditLog" a
WHERE a."businessId" IS NULL OR a."actorName" IS NULL OR a."action" IS NULL;

SELECT k."id"
FROM "ApiKey" k
WHERE k."keyHash" IS NULL OR length(k."keyHash") < 32 OR k."businessId" IS NULL;

SELECT 'audit rls off'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'AuditLog' AND c.relrowsecurity
);
