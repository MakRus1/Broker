export function appendServiceCharges<T extends { id: string }>(
  loaded: readonly T[],
  page: readonly T[],
): T[] {
  if (page.length === 0) return [...loaded];
  const loadedIds = new Set(loaded.map((charge) => charge.id));
  return [...loaded, ...page.filter((charge) => !loadedIds.has(charge.id))];
}

export function replaceServiceChargeInvoices<T extends { service_charge_id: string }>(
  loaded: readonly T[],
  page: readonly T[],
): T[] {
  if (page.length === 0) return [...loaded];
  const pageChargeIds = new Set(page.map((invoice) => invoice.service_charge_id));
  return [...loaded.filter((invoice) => !pageChargeIds.has(invoice.service_charge_id)), ...page];
}
