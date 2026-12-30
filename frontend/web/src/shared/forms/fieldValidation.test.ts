import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FormEvent } from 'react';
import type { FieldIssue, ValidatedPath } from '../api/requestValidation';
import { useFieldValidation, type ValidationScope } from './fieldValidation';

const validate = vi.fn();
vi.mock('../api/requestValidation', () => ({ validateRequest: () => validate() }));
vi.mock('../ui/scrollIntent', () => ({ scrollIntent: vi.fn() }));
vi.mock('../localization/interfaceText', () => ({ interfaceText: (key: string) => key }));

// Сохраняем состояния между вызовами хука и считаем именно вызовы каждого сеттера.
const slots: { current: unknown; writes: number }[] = [];
const effects: (() => void)[] = [];
let cursor = 0;
function nextSlot(initial: unknown) {
  return (slots[cursor++] ??= { current: initial, writes: 0 });
}
vi.mock('react', () => ({
  useRef: nextSlot,
  useState(initial: unknown) {
    const slot = nextSlot(initial);
    return [
      slot.current,
      (value: unknown) => {
        slot.writes++;
        slot.current = typeof value === 'function' ? value(slot.current) : value;
      },
    ];
  },
  useEffect(effect: () => void) {
    effects.push(effect);
  },
}));

class Input {
  name: string;
  validationMessage = '';
  focus = vi.fn();
  scrollIntoView = vi.fn();
  constructor(name: string) {
    this.name = name;
  }
  get validity() {
    return { valid: !this.validationMessage, valueMissing: false };
  }
  setCustomValidity(message: string) {
    this.validationMessage = message;
  }
  getAttribute() {
    return null;
  }
}

const path = '/test' as ValidatedPath;
const reveal = vi.fn();
function makeForm(fields: Input[]) {
  const byName = new Map(fields.map((field) => [field.name, field]));
  return {
    elements: { namedItem: (name: string) => byName.get(name) ?? null },
    querySelectorAll: () => fields.filter((field) => !field.validity.valid),
  } as unknown as ValidationScope;
}
function render() {
  cursor = 0;
  effects.length = 0;
  return useFieldValidation(reveal);
}
function refresh() {
  render();
  for (const effect of effects) effect();
  return render();
}
function fail(issues: FieldIssue[]) {
  validate.mockReturnValueOnce({ ok: false, issues });
}

beforeEach(() => {
  slots.length = 0;
  validate.mockReset();
  reveal.mockClear();
  vi.stubGlobal('HTMLInputElement', Input);
  vi.stubGlobal('HTMLTextAreaElement', class {});
  vi.stubGlobal('HTMLSelectElement', class {});
  vi.stubGlobal('HTMLButtonElement', SelectTrigger);
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    run(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([1, 256])('обновляет словарь один раз для %i новых полей', (size) => {
  const old = Array.from({ length: size }, (_, i) => new Input(`old.${i}`));
  const added = Array.from({ length: size }, (_, i) => new Input(`new.${i}`));
  const form = makeForm([...old, ...added]);
  fail(old.map(({ name }) => ({ field: name, message: 'Старая ошибка' })));
  render().check(form, path, {});
  const previous = render().errors;
  const slot = slots.find((entry) => entry.current === previous)!;
  const writes = slot.writes;
  const ownKeys = vi.fn((target: Record<string, string>) => Reflect.ownKeys(target));
  slot.current = new Proxy(previous, { ownKeys });
  fail(added.map(({ name }) => ({ field: name, message: `Ошибка ${name}` })));
  expect(render().check(form, path, {})).toBeUndefined();
  expect(slot.writes - writes).toBe(1);
  expect(ownKeys).toHaveBeenCalledTimes(1);
  const { errors } = render();
  expect(Object.keys(previous)).toHaveLength(size);
  expect(Object.keys(errors)).toHaveLength(size * 2);
  for (const field of old) expect(errors[field.name]).toBe('Старая ошибка');
  for (const field of added) expect(errors[field.name]).toBe(`Ошибка ${field.name}`);
});

it('сохраняет порядок сводки, последнее сообщение и фокус первого найденного поля', () => {
  const price = new Input('price');
  const count = new Input('count');
  const form = makeForm([count, price]);
  fail([
    { field: 'absent', message: 'Первая' },
    { field: 'price', message: 'Формат' },
    { field: 'other', message: 'Вторая' },
    { field: 'count', message: 'Количество' },
    { field: 'price', message: 'Цена' },
  ]);
  expect(render().check(form, path, {})).toBeUndefined();
  const state = refresh();
  expect(state.attempted).toBe(true);
  expect(state.errors).toEqual({ price: 'Цена', count: 'Количество' });
  expect(price.validationMessage).toBe('Цена');
  expect(state.issues).toEqual([
    { field: count, label: 'count', message: 'Количество' },
    { field: price, label: 'price', message: 'Цена' },
    { field: null, label: 'absent', message: 'Первая' },
    { field: null, label: 'other', message: 'Вторая' },
  ]);
  expect(reveal).toHaveBeenCalledTimes(1);
  expect(reveal).toHaveBeenCalledWith(price);
  expect(price.focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(count.focus).not.toHaveBeenCalled();
  state.onInput({ target: price } as unknown as FormEvent<ValidationScope>);
  expect(price.validationMessage).toBe('');
  expect(refresh().errors).toEqual({ price: '', count: 'Количество' });
  expect(count.validationMessage).toBe('Количество');
});

it('снимает прежние ошибки при повторной проверке, успехе и сбросе', () => {
  const field = new Input('name');
  const form = makeForm([field]);
  fail([{ field: 'name', message: 'Имя' }]);
  render().check(form, path, {});
  const previous = refresh().errors;
  fail([{ field: 'missing', message: 'Нет поля' }]);
  render().check(form, path, {});
  const unplaced = refresh();
  expect(field.validationMessage).toBe('');
  expect(unplaced.errors).toBe(previous);
  expect(unplaced.issues).toEqual([{ field: null, label: 'missing', message: 'Нет поля' }]);
  expect(reveal).toHaveBeenCalledTimes(1);
  fail([
    { field: 'name', message: 'Длина' },
    { field: 'missing', message: 'Нет поля' },
  ]);
  unplaced.check(form, path, {});
  const repeated = refresh();
  expect(repeated.errors).toEqual({ name: 'Длина' });
  expect(field.validationMessage).toBe('Длина');
  const body = { name: 'Анна' };
  validate.mockReturnValueOnce({ ok: true, body });
  expect(repeated.check(form, path, body)).toBe(body);
  const success = refresh();
  expect(field.validationMessage).toBe('');
  expect(success.issues).toEqual([]);
  expect(success.errors).toBe(repeated.errors);
  expect(success.attempted).toBe(true);
  fail([{ field: 'name', message: 'Имя' }]);
  success.check(form, path, {});
  refresh().reset();
  const reset = refresh();
  expect(field.validationMessage).toBe('');
  expect(reset.errors).toEqual({});
  expect(reset.issues).toEqual([]);
  expect(reset.attempted).toBe(false);
});

class SelectTrigger {
  name = 'currency';
  dataset = { selectLabel: 'Валюта по умолчанию' };
  matches = vi.fn(() => false);
  focus = vi.fn();
  scrollIntoView = vi.fn();
}

it('связывает Select со сводкой и снимает только его ошибку после выбора', () => {
  const trigger = new SelectTrigger();
  const native = new Input('name');
  const scope = makeForm([native]);
  const lookup = scope.elements.namedItem;
  scope.elements.namedItem = (name: string) =>
    name === trigger.name ? (trigger as unknown as HTMLButtonElement) : lookup(name);
  fail([
    { field: 'currency', message: 'Укажите валюту' },
    { field: 'name', message: 'Название' },
    { field: 'unknown', message: 'Нет поля' },
  ]);
  render().check(scope, path, {});
  const state = refresh();
  expect(trigger.focus).toHaveBeenCalledWith({ preventScroll: true });
  const item = state.issues.find((issue) => issue.field?.name === 'currency')!;
  expect(item).toEqual({ field: trigger, label: 'Валюта по умолчанию', message: 'Укажите валюту' });
  state.focusIssue(item.field);
  expect(trigger.focus).toHaveBeenCalledTimes(2);
  expect(state.select('currency').error).toBe('Укажите валюту');
  state.select('currency').clear();
  const fixed = refresh();
  expect(fixed.select('currency').error).toBeUndefined();
  expect(fixed.issues.map((issue) => issue.label)).toEqual(['name', 'unknown']);
  const body = { name: 'Тариф', currency: 'RUB' };
  validate.mockReturnValueOnce({ ok: true, body });
  expect(fixed.check(scope, path, body)).toBe(body);
  expect(refresh().issues).toEqual([]);
});

it('не переводит фокус на отключённый Select', () => {
  const trigger = new SelectTrigger();
  trigger.matches.mockReturnValue(true);
  const scope = makeForm([]);
  scope.elements.namedItem = () => trigger as unknown as HTMLButtonElement;
  fail([{ field: 'currency', message: 'Нет валюты' }]);
  render().check(scope, path, {});
  expect(refresh().issues).toEqual([{ field: null, label: 'currency', message: 'Нет валюты' }]);
  expect(trigger.focus).not.toHaveBeenCalled();
});
