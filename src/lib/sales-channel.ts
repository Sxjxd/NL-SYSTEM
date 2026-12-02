export const salesChannelValues = ["INSTAGRAM", "FACEBOOK", "WALK_IN", "OTHER"] as const;

export type SalesChannelValue = (typeof salesChannelValues)[number];

export const salesChannelLabels: Record<SalesChannelValue, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  WALK_IN: "Walk-in",
  OTHER: "Other",
};

export function salesChannelLabel(value: string | null | undefined) {
  if (!value) return "Not recorded";
  return salesChannelLabels[value as SalesChannelValue] ?? value;
}

export function parseSalesChannel(value: unknown): SalesChannelValue | null {
  if (typeof value !== "string") return null;
  return salesChannelValues.includes(value as SalesChannelValue)
    ? (value as SalesChannelValue)
    : null;
}
