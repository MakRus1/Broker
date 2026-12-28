import { CalendarDate } from '../../shared/dates/CalendarDate';
import type { ColumnFilter } from '../registry/registryFilters';

export function salesWorkFilters(subject: string, displayName: string, now = new Date()) {
  const today = CalendarDate.fromISO(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  );
  return [
    {
      id: 'mine',
      filter: { field: 'manager_subject', values: [subject], labels: { [subject]: displayName } },
    },
    { id: 'overdue', filter: { field: 'next_action_date', date_to: today.addDays(-1) } },
    { id: 'today', filter: { field: 'next_action_date', date_from: today, date_to: today } },
    { id: 'noAction', filter: { field: 'next_action', empty: true } },
    { id: 'noContacts', filter: { field: 'has_contacts', values: ['false'] } },
  ] as const satisfies readonly { id: string; filter: ColumnFilter }[];
}
function sameNumber(left: ColumnFilter['number'], right: ColumnFilter['number']) {
  return (
    left === right ||
    (left !== undefined &&
      right !== undefined &&
      left.op === right.op &&
      left.value === right.value &&
      left.to === right.to)
  );
}

function sameMoney(left: ColumnFilter['money'], right: ColumnFilter['money']) {
  return (
    left === right ||
    (left !== undefined &&
      right !== undefined &&
      left.length === right.length &&
      left.every(
        (condition, index) =>
          condition.currency === right[index].currency &&
          sameNumber(condition.number, right[index].number),
      ))
  );
}

export function hasWorkFilter(filters: ColumnFilter[] | undefined, expected: ColumnFilter) {
  let serializedExpected: string | undefined;
  let serialized = false;
  return (filters ?? []).some(
    (filter) =>
      filter.field === expected.field &&
      filter.empty === expected.empty &&
      filter.query === expected.query &&
      (filter.values === expected.values ||
        JSON.stringify(filter.values) ===
          (serialized
            ? serializedExpected
            : ((serializedExpected = JSON.stringify(expected.values)),
              (serialized = true),
              serializedExpected))) &&
      filter.date_from?.toString() === expected.date_from?.toString() &&
      filter.date_to?.toString() === expected.date_to?.toString() &&
      sameNumber(filter.number, expected.number) &&
      sameMoney(filter.money, expected.money),
  );
}
export function toggleWorkFilter(
  filters: ColumnFilter[] | undefined,
  expected: ColumnFilter,
): ColumnFilter[] {
  const others = (filters ?? []).filter((filter) => filter.field !== expected.field);
  return hasWorkFilter(filters, expected) ? others : [...others, expected];
}
