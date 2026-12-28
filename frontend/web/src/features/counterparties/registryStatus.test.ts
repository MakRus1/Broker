import { describe, expect, it } from 'vitest';
import { registryStatus } from './registry';

describe('registryStatus', () => {
  it('возвращает неизвестные коды строками, включая свойства прототипа', () => {
    for (const value of ['constructor', 'toString', '__proto__', 'UNKNOWN']) {
      expect(registryStatus(value)).toBe(value);
    }
  });

  it('сохраняет подписи известных состояний и отсутствие статуса', () => {
    expect(registryStatus('ACTIVE')).toBe('Действующая');
    expect(registryStatus('LIQUIDATING')).toBe('В процессе ликвидации');
    expect(registryStatus('LIQUIDATED')).toBe('Ликвидирована');
    expect(registryStatus('BANKRUPT')).toBe('Банкротство');
    expect(registryStatus('REORGANIZING')).toBe('В процессе реорганизации');
    expect(registryStatus(null)).toBe('Нет сведений о статусе');
    expect(registryStatus('')).toBe('Нет сведений о статусе');
  });
});
