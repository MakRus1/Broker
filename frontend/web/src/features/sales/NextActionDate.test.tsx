import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { translate, type MessageKey } from '../../../../shared/i18n/catalog';
import { NextActionDate } from './NextActionDate';

let locale: 'ru' | 'en' = 'ru';
vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    locale,
    translate: (key: MessageKey) => translate(locale, key),
  }),
}));

// Минимальный DOM для ReactDOM в Node. Хуки, эффекты и размонтирование настоящие.
class ElementStub {
  nodeType = 1;
  ownerDocument = documentStub;
  children: ElementStub[] = [];
  attributes = new Map<string, string>();
  textContent = '';
  constructor(public tagName: string) {}
  addEventListener() {}
  removeEventListener() {}
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  appendChild(child: ElementStub) {
    this.children.push(child);
  }
  removeChild(child: ElementStub) {
    this.children.splice(this.children.indexOf(child), 1);
  }
}
const documentStub = {
  nodeType: 9,
  addEventListener() {},
  createElement: (tag: string): ElementStub => new ElementStub(tag),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('форматирует только при смене даты или языка и обновляет срок до закрытия', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 0, 1, 23, 59, 30));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', {
    document: documentStub,
    HTMLIFrameElement: class {},
    setInterval,
    clearInterval,
  });
  const container = new ElementStub('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  const render = (date?: string) => act(() => root.render(<NextActionDate date={date} />));
  const formatted = vi.fn();
  const Original = Intl.DateTimeFormat;
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locales, options) {
    const instance = new Original(locales, options);
    const format = instance.format;
    return Object.defineProperty(instance, 'format', {
      value: (value?: Date | number) => {
        formatted(value);
        return format(value);
      },
    });
  });
  const check = (date: string, text: string, label: string) => {
    const [time, status] = container.children[0].children;
    expect(time.tagName).toBe('time');
    expect(time.attributes.get('dateTime')).toBe(date);
    expect(time.textContent).toBe(text);
    expect(status.textContent).toBe(label);
  };
  try {
    render('2026-01-02');
    check('2026-01-02', '02.01.2026', 'Скоро');
    expect(formatted).toHaveBeenCalledExactlyOnceWith(new Date(2026, 0, 2));
    render('2026-01-02');
    act(() => {
      vi.advanceTimersByTime(59999);
    });
    check('2026-01-02', '02.01.2026', 'Скоро');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    check('2026-01-02', '02.01.2026', 'Сегодня');
    expect(formatted).toHaveBeenCalledTimes(1);
    render('2026-01-01');
    check('2026-01-01', '01.01.2026', 'Просрочено');
    locale = 'en';
    render('2026-01-01');
    check('2026-01-01', '1/1/2026', 'Overdue');
    expect(formatted).toHaveBeenCalledTimes(3);
    render();
    expect(container.children[0].children).toHaveLength(0);
    expect(container.children[0].textContent).toBe('—');
    expect(formatted).toHaveBeenCalledTimes(3);
    render('2026-01-02');
    expect(vi.getTimerCount()).toBe(1);
  } finally {
    act(() => root.unmount());
  }
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(60000);
  expect(formatted).toHaveBeenCalledTimes(4);
});
