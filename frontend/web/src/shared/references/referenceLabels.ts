// Подпись ссылки из ответа BFF: название контрагента или номер договора.
// BFF сам берёт подписи у соседних сервисов, фронт только находит их по ID.
export type ReferenceLabel = { id: string; label: string };

// Подписи нет, если у пользователя нет права, записи нет или справочник не ответил.
export function referenceLabel(labels: readonly ReferenceLabel[] | undefined, id?: string | null) {
  if (!id) return undefined;
  return labels?.find((item) => item.id === id)?.label;
}
