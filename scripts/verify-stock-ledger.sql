-- On-hand from the ledger must match the pre-ledger formula for every SKU.
-- Expect zero rows. Run after applying 20261202180000_stock_ledger, and again
-- any time you want to confirm history was not rewritten.
--
--   psql "$DIRECT_URL" -f scripts/verify-stock-ledger.sql

SELECT
    v."sku",
    (
        COALESCE((SELECT SUM(s."qty") FROM "StockIn" s WHERE s."variantId" = v."id"), 0)
        + COALESCE((SELECT SUM(a."qtyDelta") FROM "StockAdjustment" a WHERE a."variantId" = v."id"), 0)
        - COALESCE((
            SELECT SUM(ii."qty")
            FROM "InvoiceItem" ii
            JOIN "Invoice" i ON i."id" = ii."invoiceId"
            WHERE ii."variantId" = v."id" AND i."status" = 'ISSUED'
        ), 0)
    ) AS legacy_on_hand,
    COALESCE(ledger.on_hand, 0) AS ledger_on_hand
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
ORDER BY v."sku";
