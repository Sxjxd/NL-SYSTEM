-- Purchase order checks. Expect zero rows.
--
--   psql "$DIRECT_URL" -f scripts/verify-purchase-orders.sql

-- Received quantity cannot exceed the quantity ordered.
SELECT l."id", l."qty", l."qtyReceived"
FROM "PurchaseOrderLine" l
WHERE l."qtyReceived" > l."qty" OR l."qtyReceived" < 0 OR l."qty" <= 0;

-- A receipt linked to a purchase order line must also be a ledger receipt.
SELECT s."id"
FROM "StockIn" s
LEFT JOIN "InventoryMovement" m
  ON m."stockInId" = s."id" AND m."type" = 'RECEIPT'
WHERE s."purchaseOrderLineId" IS NOT NULL
  AND m."id" IS NULL;
