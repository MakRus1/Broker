import { expect, it } from 'vitest';
import { newColumnIds, restoreColumns, restoreKnownColumns } from './registryPreferences';

const labelKey = 'registryField.name' as const;

it('восстанавливает широкий реестр с линейным числом чтений идентификаторов', () => {
  for (const size of [64, 128]) {
    let definitionReads = 0;
    let savedReads = 0;
    const ids = Array.from({ length: size }, (_, index) => `column-${index}`);
    const definitions = ids.map((id) => ({
      get id() {
        definitionReads++;
        return id;
      },
      labelKey,
      width: 200,
    }));
    const savedIds = ids.slice(size / 2).reverse();
    const saved = savedIds.flatMap((id, index) =>
      [`removed-${index}`, id, id].map((savedId) => ({
        get id() {
          savedReads++;
          return savedId;
        },
        visible: false,
        width: 240,
      })),
    );

    expect(restoreColumns(saved, definitions)).toEqual([
      ...savedIds.map((id) => ({ id, visible: false, width: 240 })),
      ...ids.slice(0, size / 2).map((id) => ({ id, visible: true, width: 200 })),
    ]);
    expect(definitionReads + savedReads).toBeLessThanOrEqual(
      2 * (definitions.length + saved.length),
    );
  }
});

it('ищет новые поля в порядке определений с линейным числом чтений списка знакомых полей', () => {
  for (const size of [64, 128]) {
    let knownReads = 0;
    const definitions = Array.from({ length: size }, (_, index) => ({
      id: `column-${index}`,
      labelKey,
      width: 200,
    }));
    const known = definitions
      .filter((_, index) => index % 2 === 0)
      .flatMap(({ id }) => [id, 'removed', id]);
    known.forEach((id, index) => {
      Object.defineProperty(known, index, {
        get() {
          knownReads++;
          return id;
        },
      });
    });

    expect(newColumnIds(Object.freeze(known), definitions)).toEqual(
      definitions.filter((_, index) => index % 2 === 1).map(({ id }) => id),
    );
    expect(knownReads).toBeLessThanOrEqual(2 * (known.length + definitions.length));
  }
});

it('сохраняет приоритет записей, значения по умолчанию и границы ширины', () => {
  const definitions = Object.freeze(
    [
      { id: 'name', labelKey, width: 300, required: true },
      { id: 'hidden', labelKey, width: 180, defaultVisible: false },
      { id: 'low', labelKey, width: 200 },
      { id: 'high', labelKey, width: 220 },
      { id: 'name', labelKey, width: 500 },
      { id: 'hidden', labelKey, width: 450 },
      { id: 'required', labelKey, width: 160, required: true, defaultVisible: false },
    ].map((definition) => Object.freeze(definition)),
  );
  const saved = Object.freeze([
    null,
    Object.freeze({ id: 'unknown', width: 170 }),
    Object.freeze({ id: 'high', visible: false, width: 1000 }),
    Object.freeze({ id: 'name', visible: false, width: Infinity }),
    Object.freeze({ id: 'name', visible: true, width: 700 }),
    Object.freeze({ id: 'low', width: 20 }),
  ]);

  expect(restoreColumns(saved, definitions)).toEqual([
    { id: 'high', visible: false, width: 900 },
    { id: 'name', visible: true, width: 300 },
    { id: 'low', visible: true, width: 120 },
    { id: 'hidden', visible: false, width: 180 },
    { id: 'required', visible: true, width: 160 },
  ]);
  expect(newColumnIds(restoreKnownColumns(undefined), definitions)).toEqual([]);
  expect(newColumnIds(restoreKnownColumns([]), definitions)).toEqual([
    'name',
    'hidden',
    'low',
    'high',
    'name',
    'hidden',
    'required',
  ]);
});
