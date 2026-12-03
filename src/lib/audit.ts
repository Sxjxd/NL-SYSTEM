export function changedFields(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  for (const key of keys) {
    const left = before?.[key] ?? null;
    const right = after?.[key] ?? null;
    if (JSON.stringify(left) !== JSON.stringify(right)) {
      previous[key] = left;
      next[key] = right;
    }
  }
  return {
    before: before ? previous : null,
    after: after ? next : null,
  };
}
