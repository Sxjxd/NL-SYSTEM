-- Sales report schema checks. Expect zero rows.
--
--   psql "$DIRECT_URL" -f scripts/verify-sales-report.sql

SELECT 'missing salesChannel'
WHERE NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_name = 'Invoice' AND column_name = 'salesChannel'
);

SELECT 'missing card method'
WHERE NOT EXISTS (
  SELECT 1
  FROM pg_enum e
  JOIN pg_type t ON t.oid = e.enumtypid
  WHERE t.typname = 'PaymentMethod' AND e.enumlabel = 'CARD'
);

SELECT 'missing report index'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_indexes WHERE indexname = 'Invoice_businessId_issuedDate_idx'
);
