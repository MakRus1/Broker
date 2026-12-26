export function availableServiceCharges<T extends { id: string }>(
  candidates: readonly T[],
  selected: readonly { id: string }[],
): T[] {
  if (candidates.length === 0) return [];
  if (selected.length === 0) return candidates.slice();

  const selectedIds = new Set(selected.map((charge) => charge.id));
  return candidates.filter((charge) => !selectedIds.has(charge.id));
}
