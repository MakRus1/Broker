import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseDraft, useDraftRecovery } from './useDraftRecovery';

const slots: { current: unknown }[] = [];
const effects: (() => void)[] = [];
let cursor = 0;
let changed = false;
function nextSlot(initial: unknown) {
  return (slots[cursor++] ??= { current: initial });
}

vi.mock('react', () => ({
  useRef: nextSlot,
  useState(initial: unknown) {
    const slot = nextSlot(initial);
    return [
      slot.current,
      (value: unknown) => {
        const next = typeof value === 'function' ? value(slot.current) : value;
        if (!Object.is(slot.current, next)) changed = true;
        slot.current = next;
      },
    ];
  },
  useEffect(effect: () => void, deps: unknown[]) {
    const slot = nextSlot(undefined);
    const previous = slot.current as unknown[] | undefined;
    if (previous && deps.every((value, i) => Object.is(value, previous[i]))) return;
    slot.current = deps;
    effects.push(effect);
  },
}));

const entries = new Map<string, string>();
const getItem = vi.fn((card: string) => entries.get(card) ?? null);
const write = vi.fn((card: string, raw: string) => {
  entries.set(card, raw);
});
const onRestore = vi.fn();

beforeEach(() => {
  slots.length = 0;
  entries.clear();
  getItem.mockClear();
  write.mockClear();
  onRestore.mockClear();
  vi.stubGlobal('localStorage', {
    getItem,
    setItem: write,
    removeItem: (card: string) => entries.delete(card),
  });
  vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function render(
  card: string,
  note: string,
  options: { revision?: number; dirty?: boolean; enabled?: boolean } = {},
) {
  // Повторяем рендер после служебных обновлений состояния до стабилизации эффектов.
  for (let pass = 0; pass < 10; pass++) {
    cursor = 0;
    changed = false;
    effects.length = 0;
    const result = useDraftRecovery({
      storageKey: card,
      value: { note },
      revision: 1,
      dirty: true,
      enabled: true,
      onRestore,
      ...options,
    });
    for (const effect of effects) effect();
    if (!changed) return result;
  }
  throw new Error('Состояние формы не стабилизировалось');
}

function read(card: string) {
  return parseDraft(entries.get(card) ?? null);
}

it('записывает большой черновик один раз на правку или смену редакции', () => {
  const note = 'Строка черновика\n'.repeat(10000);
  render('a', '', { dirty: false });
  expect(write).not.toHaveBeenCalled();
  expect(render('a', note).persisted).toBe(true);
  render('a', note);
  render('a', note, { enabled: false });
  render('a', note);
  expect(write).toHaveBeenCalledTimes(1);
  expect(read('a')).toEqual({
    version: 1,
    revision: 1,
    savedAt: expect.any(Number),
    value: { note },
  });
  const edited = note + 'Дополнение';
  render('a', edited);
  expect(write).toHaveBeenCalledTimes(2);
  expect(read('a')?.value).toEqual({ note: edited });
  render('a', edited, { revision: 2 });
  expect(write).toHaveBeenCalledTimes(3);
  expect(read('a')).toMatchObject({ revision: 2, value: { note: edited } });
});

it('разделяет карточки и заново сохраняет данные после очистки чистой формы', () => {
  render('a', 'Первая');
  render('b', 'Вторая');
  expect(write).toHaveBeenCalledTimes(2);
  expect(read('a')?.value).toEqual({ note: 'Первая' });
  expect(read('b')?.value).toEqual({ note: 'Вторая' });
  expect(render('b', '', { dirty: false }).persisted).toBe(false);
  expect(entries.has('b')).toBe(false);
  render('b', 'Вторая');
  expect(write).toHaveBeenCalledTimes(3);
  render('c', 'Вторая');
  expect(write).toHaveBeenCalledTimes(4);
  expect(read('c')?.value).toEqual({ note: 'Вторая' });
  expect(render('a', 'Новая').candidate?.value).toEqual({ note: 'Первая' });
  expect(write).toHaveBeenCalledTimes(4);
});

it('не записывает отключённую форму и ждёт решения по найденному черновику', () => {
  render('a', 'Текст', { enabled: false });
  expect(write).not.toHaveBeenCalled();
  render('a', 'Текст');
  render('b', '', { dirty: false });
  const pending = render('a', 'Другой текст');
  expect(pending.candidate?.value).toEqual({ note: 'Текст' });
  expect(pending.stale).toBe(false);
  const stale = render('a', 'Другой текст', { revision: 2 });
  expect(stale.stale).toBe(true);
  stale.restore();
  expect(onRestore).not.toHaveBeenCalled();
  expect(write).toHaveBeenCalledTimes(1);
  expect(read('a')?.value).toEqual({ note: 'Текст' });
  render('a', 'Другой текст').restore();
  expect(onRestore).toHaveBeenCalledWith({ note: 'Текст' });
  expect(render('a', 'Текст').candidate).toBeNull();
});

it.each(['discard', 'markSaved'] as const)('не воскрешает черновик после %s', (action) => {
  const draft = render('a', 'Правка');
  draft[action]();
  const cleared = render('a', 'Правка');
  expect(cleared.persisted).toBe(false);
  expect(cleared.saved).toBe(action === 'markSaved');
  render('a', 'Правка', { revision: 2 });
  expect(entries.has('a')).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
  expect(render('a', 'Новая правка', { revision: 2 }).persisted).toBe(true);
  expect(write).toHaveBeenCalledTimes(2);
  expect(read('a')).toMatchObject({ revision: 2, value: { note: 'Новая правка' } });
});

it('показывает ошибку записи и сохраняет следующую правку после восстановления доступа', () => {
  write.mockImplementationOnce(() => {
    throw new Error('Хранилище недоступно');
  });
  const failed = render('a', 'Первая правка');
  expect(failed.failed).toBe(true);
  expect(failed.persisted).toBe(false);
  expect(entries.has('a')).toBe(false);
  const recovered = render('a', 'Вторая правка');
  expect(recovered.failed).toBe(false);
  expect(recovered.persisted).toBe(true);
  expect(write).toHaveBeenCalledTimes(2);
  expect(read('a')?.value).toEqual({ note: 'Вторая правка' });
});

it('не перезаписывает черновик другой карточки при однократной ошибке чтения', () => {
  render('a', 'Черновик А');
  render('b', 'Черновик Б');
  const original = entries.get('b');
  const pending = render('a', 'Изменённая форма А');
  expect(pending.candidate?.value).toEqual({ note: 'Черновик А' });
  write.mockClear();
  getItem.mockClear();
  getItem.mockImplementationOnce(() => {
    throw new Error('Чтение временно недоступно');
  });
  const failed = render('b', 'Изменённая форма Б');
  expect(failed.failed).toBe(true);
  expect(failed.persisted).toBe(false);
  expect(failed.candidate).toBeNull();
  expect(render('b', 'Изменённая форма Б').failed).toBe(true);
  expect(getItem).toHaveBeenCalledTimes(1);
  expect(getItem).toHaveBeenCalledWith('b');
  expect(write).not.toHaveBeenCalled();
  expect(entries.get('b')).toBe(original);
  const recovered = render('b', 'Следующая правка Б');
  expect(getItem).toHaveBeenCalledTimes(2);
  expect(recovered.failed).toBe(false);
  expect(recovered.candidate?.value).toEqual({ note: 'Черновик Б' });
  expect(write).not.toHaveBeenCalled();
  expect(entries.get('b')).toBe(original);
  recovered.restore();
  expect(onRestore).toHaveBeenCalledWith({ note: 'Черновик Б' });
  expect(read('a')?.value).toEqual({ note: 'Черновик А' });
});

it('разрешает запись после успешного повторного чтения пустой карточки', () => {
  getItem.mockImplementationOnce(() => {
    throw new Error('Чтение временно недоступно');
  });
  expect(render('a', 'Первая правка').failed).toBe(true);
  expect(write).not.toHaveBeenCalled();
  const recovered = render('a', 'Вторая правка');
  expect(getItem).toHaveBeenCalledTimes(2);
  expect(recovered.failed).toBe(false);
  expect(recovered.persisted).toBe(true);
  expect(write).toHaveBeenCalledTimes(1);
  expect(read('a')?.value).toEqual({ note: 'Вторая правка' });
});
