-- Local only. Expect psql to exit non-zero with "AuditLog is append-only".
-- Do not run this against production.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO "AuditLog" (id, "businessId", "actorName", action, "entityType", summary)
SELECT 'verify_tmp_audit', id, 'verify', 'verify', 'Verify', 'verify row'
FROM "Business" LIMIT 1;
UPDATE "AuditLog" SET action = 'tampered' WHERE id = 'verify_tmp_audit';
ROLLBACK;
