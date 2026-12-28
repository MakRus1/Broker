import { describe, expect, it } from 'vitest';
import { referenceLabel } from './referenceLabels';

type Label = NonNullable<Parameters<typeof referenceLabel>[0]>[number];

function label(id: string, value: string): Label {
  return { id, label: value } as Label;
}

describe('referenceLabel: пустая подпись', () => {
  it('не использует пустую подпись первого совпадения и не подставляет дубликат', () => {
    for (const value of ['', ' ', '\t\n', '\u00a0']) {
      const labels = [label('ключ', value), label('ключ', 'Вторая подпись')];

      expect(referenceLabel(labels, 'ключ')).toBeUndefined();
    }
  });

  it('возвращает содержательную подпись без обрезки и сравнивает ключ точно', () => {
    const labels = [label(' ключ ', ' \tПодпись\u00a0'), label('ключ', 'Другая')];

    expect(referenceLabel(labels, ' ключ ')).toBe(' \tПодпись\u00a0');
    expect(referenceLabel(labels, 'ключ')).toBe('Другая');
    expect(referenceLabel(labels, ' ключ')).toBeUndefined();
  });

  it('не обращается к элементам при пустом ключе', () => {
    let reads = 0;
    const labels = new Proxy([label('', 'Подпись')], {
      get(target, property, receiver) {
        if (property === '0') reads += 1;
        return Reflect.get(target, property, receiver);
      },
    });

    for (const id of ['', ' \t\u00a0', null, undefined]) {
      expect(referenceLabel(labels, id)).toBeUndefined();
    }
    expect(reads).toBe(0);
  });
});
