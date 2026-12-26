export function reissueStockError(input: {
  sku: string;
  requested: number;
  onHand: number;
  isPreOrder: boolean;
}): string | null {
  if (input.isPreOrder) return null;
  if (input.requested <= input.onHand) return null;
  return `${input.sku} has only ${input.onHand} on hand. Requested ${input.requested}. Use pre-order to reserve the next shipment.`;
}
