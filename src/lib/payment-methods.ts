export const paymentMethodValues = [
  "BANK",
  "CASH",
  "CARD",
  "COD",
  "TRANSFER",
  "KOKO",
  "OTHER",
] as const;

export type PaymentMethodValue = (typeof paymentMethodValues)[number];

export const paymentMethodLabels: Record<PaymentMethodValue, string> = {
  BANK: "Bank transfer",
  CASH: "Cash",
  CARD: "Card",
  COD: "Cash on delivery",
  TRANSFER: "Bank transfer",
  KOKO: "KOKO Pay (3 installments)",
  OTHER: "Other",
};

/** Older rows used TRANSFER. It is the same method as BANK and is not offered again. */
export function canonicalPaymentMethod(method: string | null | undefined) {
  if (!method) return "";
  if (method === "TRANSFER") return "BANK";
  return method;
}

export const paymentMethodOptions = paymentMethodValues
  .filter((value) => value !== "TRANSFER")
  .map((value) => ({
    value,
    label: paymentMethodLabels[value],
  }));

export function paymentMethodLabel(method: string | null | undefined) {
  const canonical = canonicalPaymentMethod(method);
  if (!canonical) return "";
  return paymentMethodLabels[canonical as PaymentMethodValue] ?? canonical;
}
