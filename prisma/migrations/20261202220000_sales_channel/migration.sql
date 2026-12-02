-- Phase 4 sales channel and report indexes.
--
-- Additive. Existing invoices stay "not recorded" because the new column is empty.
-- Card is added as a payment method. Existing payments are not changed.
-- Run in one transaction:
--
--   psql "$DIRECT_URL" -v ON_ERROR_STOP=1 --single-transaction \
--     -f prisma/migrations/20261202220000_sales_channel/migration.sql
--
-- Then:
--
--   npx prisma migrate resolve --applied 20261202220000_sales_channel
--
-- Reverse steps are commented at the bottom. PostgreSQL cannot remove a value
-- from PaymentMethod, so Card stays in the list if this is reversed. That does
-- not change old payments.

CREATE TYPE "SalesChannel" AS ENUM ('INSTAGRAM', 'FACEBOOK', 'WALK_IN', 'OTHER');

ALTER TABLE "Invoice" ADD COLUMN "salesChannel" "SalesChannel";

ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CARD';

CREATE INDEX "Invoice_businessId_issuedDate_idx" ON "Invoice"("businessId", "issuedDate");
CREATE INDEX "Payment_businessId_date_idx" ON "Payment"("businessId", "date");
CREATE INDEX "Expense_businessId_date_idx" ON "Expense"("businessId", "date");

-- ---------------------------------------------------------------------------
-- REVERSE. Take a backup first. Card cannot be removed from PaymentMethod.
--
-- DROP INDEX IF EXISTS "Invoice_businessId_issuedDate_idx";
-- DROP INDEX IF EXISTS "Payment_businessId_date_idx";
-- DROP INDEX IF EXISTS "Expense_businessId_date_idx";
-- ALTER TABLE "Invoice" DROP COLUMN IF EXISTS "salesChannel";
-- DROP TYPE IF EXISTS "SalesChannel";
-- ---------------------------------------------------------------------------
