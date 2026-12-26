import { expect, it } from 'vitest';
import { restoreColumns } from './registryPreferences';

const labelKey = 'registryField.name' as const;

it('прекращает чтение после восстановления всех уникальных столбцов', () => {
  const definitions = [
    { id: 'name', labelKey, width: 300, required: true },
    { id: 'name', labelKey, width: 500 },
    { id: 'amount', labelKey, width: 200 },
  ];
  const saved = [
    { id: 'unknown', visible: true, width: 200 },
    { id: 'amount', visible: false, width: 1000 },
    { id: 'amount', visible: true, width: 250 },
    { id: 'name', visible: false, width: 20 },
    { id: 'name', visible: true, width: 400 },
  ];
  let reads = 0;
  saved.forEach((entry, index) => {
    Object.defineProperty(saved, index, {
      get() {
        reads++;
        return entry;
      },
    });
  });

  expect(restoreColumns(saved, definitions)).toEqual([
    { id: 'amount', visible: false, width: 900 },
    { id: 'name', visible: true, width: 120 },
  ]);
  expect(reads).toBe(4);
});

it('не читает элементы настроек при пустых определениях', () => {
  const saved = [{ id: 'name', visible: true, width: 200 }];
  let reads = 0;
  Object.defineProperty(saved, 0, {
    get() {
      reads++;
      return { id: 'name', visible: true, width: 200 };
    },
  });

  expect(restoreColumns(saved, [])).toEqual([]);
  expect(reads).toBe(0);
});

it('добавляет отсутствующие столбцы после чтения всех настроек', () => {
  const definitions = [
    { id: 'name', labelKey, width: 300 },
    { id: 'amount', labelKey, width: 200, defaultVisible: false },
  ];
  const saved = [{ id: 'name', visible: false, width: 250 }];
  let reads = 0;
  Object.defineProperty(saved, 0, {
    get() {
      reads++;
      return { id: 'name', visible: false, width: 250 };
    },
  });

  expect(restoreColumns(saved, definitions)).toEqual([
    { id: 'name', visible: false, width: 250 },
    { id: 'amount', visible: false, width: 200 },
  ]);
  expect(reads).toBe(1);
});
