import type { ReferenceLabel } from '../api/bff';
export type { ReferenceLabel };

// Подписи нет, если у пользователя нет права, записи нет или справочник не ответил.
export function referenceLabel(labels: readonly ReferenceLabel[] | undefined, id?: string | null) {
  if (!id) return undefined;
  return labels?.find((item) => item.id === id)?.label;
}
