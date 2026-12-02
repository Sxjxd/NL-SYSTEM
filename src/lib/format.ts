export function formatLkr(amount: number) {
  return new Intl.NumberFormat("en-LK", {
    style: "currency",
    currency: "LKR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Short label for tiles. Full rupees stay on the tooltip via formatLkr. */
export function formatLkrCompact(amount: number) {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000;
    const text = millions >= 10 ? millions.toFixed(0) : millions.toFixed(1).replace(/\.0$/, "");
    return `${sign}LKR ${text}m`;
  }
  if (abs >= 1_000) {
    const thousands = abs / 1_000;
    const text = thousands >= 10 ? Math.round(thousands).toString() : thousands.toFixed(1).replace(/\.0$/, "");
    return `${sign}LKR ${text}k`;
  }
  return formatLkr(amount);
}

export function formatPct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

export function invoiceYearKey(date: Date) {
  return String(date.getFullYear()).slice(-2);
}

export function formatInvoiceNo(date: Date, orderNumber: number) {
  return `${invoiceYearKey(date)}${String(orderNumber).padStart(3, "0")}`;
}

