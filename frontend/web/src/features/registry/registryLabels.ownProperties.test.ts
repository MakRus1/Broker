import { describe, expect, it, vi } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { localizeRegistryFields, registryFieldLabel, registryValueLabel } from './registryLabels';

vi.mock('../../../../shared/i18n/catalog', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../../shared/i18n/catalog')>();
  return { ...original, translate: vi.fn(original.translate) };
});

describe('подписи реестра', () => {
  it('не передаёт унаследованные ключи переводчику', () => {
    vi.mocked(translate).mockClear();
    for (const key of ['constructor', 'toString', '__proto__']) {
      expect(registryFieldLabel(key, 'en')).toBeUndefined();
      expect(registryFieldLabel(key, 'en', 'shipments')).toBeUndefined();
      expect(registryValueLabel('status', key, 'en')).toBeUndefined();
      expect(registryValueLabel(key, 'draft', 'en')).toBeUndefined();
    }
    expect(translate).not.toHaveBeenCalled();
  });

  it('не принимает унаследованные свойства за подписи полей, реестров и кодов', () => {
    for (const key of ['constructor', 'toString', '__proto__']) {
      expect(registryFieldLabel(key, 'en')).toBeUndefined();
      expect(registryFieldLabel('number', 'en', key)).toBe(registryFieldLabel('number', 'en'));
      expect(registryValueLabel(key, 'draft', 'en')).toBeUndefined();
      expect(registryValueLabel('status', key, 'en')).toBeUndefined();
    }
    expect(registryFieldLabel('unknown', 'en')).toBeUndefined();
    expect(registryValueLabel('status', 'unknown', 'en')).toBeUndefined();
  });

  it('не использует свойства унаследованного конструктора как словарь', () => {
    const expected = translate('en', 'registryField.name');
    vi.mocked(translate).mockClear();
    expect(registryFieldLabel('name', 'en', 'constructor')).toBe(expected);
    expect(translate).toHaveBeenCalledExactlyOnceWith('en', 'registryField.name');

    vi.mocked(translate).mockClear();
    expect(registryValueLabel('constructor', 'name', 'en')).toBeUndefined();
    expect(translate).not.toHaveBeenCalled();
  });

  it('сохраняет приоритет подписей и исходный идентификатор неизвестного поля', () => {
    expect(registryFieldLabel('number', 'en', 'shipments')).toBe('Shipment number');
    expect(registryFieldLabel('number', 'en', 'unknown')).toBe(
      translate('en', 'registryField.number'),
    );
    expect(registryValueLabel('type', 'container', 'en')).toBe('Container');
    const fields = [
      { id: 'constructor', kind: 'date', sortable: false, case_insensitive: false } as const,
      { id: 'unknown', kind: 'date', sortable: false, case_insensitive: false } as const,
    ];
    expect(localizeRegistryFields(fields, 'en', 'shipments')).toEqual([
      { ...fields[0], label: 'constructor' },
      { ...fields[1], label: 'unknown' },
    ]);
  });
});
