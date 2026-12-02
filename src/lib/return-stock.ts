export const CUSTOMER_RETURN_REASON = "Customer return";
export const FULL_RETURN_REVERSAL_REASON = "Full return status";
export const NOT_RESTOCKED_REASON = "Not restocked";

export type FullReturnAdjustment = {
  variantId: string;
  qtyDelta: number;
  reason: string;
  notes: string;
};

/**
 * Marking an invoice RETURNED stops the stock formula from deducting the sale.
 * Partial restocks already added stock back, and "do not restock" lines must
 * stay out. These adjustments keep both cases from drifting when the status flips.
 * The return lines created as part of the status flip itself are not included.
 */
export function adjustmentsForFullReturnStatus(input: {
  invoiceNo: string;
  priorReturnItems: { variantId: string; qty: number; restock: boolean }[];
  priorRestockAdjustments: { variantId: string; qtyDelta: number }[];
}): FullReturnAdjustment[] {
  const notes = `Full return of ${input.invoiceNo}`;
  const adjustments: FullReturnAdjustment[] = [];

  for (const item of input.priorReturnItems) {
    if (item.restock || item.qty <= 0 || !item.variantId) continue;
    adjustments.push({
      variantId: item.variantId,
      qtyDelta: -item.qty,
      reason: NOT_RESTOCKED_REASON,
      notes: `${notes}: kept out of stock (return was not restocked)`,
    });
  }

  for (const adjustment of input.priorRestockAdjustments) {
    if (adjustment.qtyDelta <= 0 || !adjustment.variantId) continue;
    adjustments.push({
      variantId: adjustment.variantId,
      qtyDelta: -adjustment.qtyDelta,
      reason: FULL_RETURN_REVERSAL_REASON,
      notes: `${notes}: reversal of partial restock so stock is not counted twice`,
    });
  }

  return adjustments;
}
