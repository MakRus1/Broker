export function availableServiceCharges<T extends { id: string }>(
  candidates: readonly T[],
  selected: readonly { id: string }[],
): T[] {
  const selectedIds = new Set(selected.map((charge) => charge.id));
  return candidates.filter((charge) => !selectedIds.has(charge.id));
}
