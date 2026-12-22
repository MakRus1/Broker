import { act, createElement, startTransition, Suspense, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseDraft, useDraftRecovery } from './useDraftRecovery';

let root: Root;
let committedCard: string;
let currentDraft: ReturnType<typeof useDraftRecovery>;

const entries = new Map<string, string>();
const removeItem = vi.fn((card: string) => entries.delete(card));
const onRestore = vi.fn();

beforeEach(() => {
  entries.clear();
  committedCard = '';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  removeItem.mockClear();
  onRestore.mockClear();
  vi.stubGlobal('localStorage', {
    getItem: (card: string) => entries.get(card) ?? null,
    setItem: (card: string, raw: string) => entries.set(card, raw),
    removeItem,
  });
  // Компонент возвращает null, поэтому React DOM нужен только контейнер для корня.
  const ownerDocument = { addEventListener: vi.fn(), activeElement: null, body: null };
  vi.stubGlobal('document', ownerDocument);
  vi.stubGlobal('window', {
    document: ownerDocument,
    HTMLIFrameElement: class {},
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  });
  root = createRoot({
    nodeType: 1,
    tagName: 'DIV',
    ownerDocument,
    addEventListener: vi.fn(),
  } as unknown as HTMLElement);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

type CardProps = {
  card: string;
  note: string;
  revision: number;
  wait?: () => void;
  action?: () => void;
};

function LayoutAction({ action }: { action: () => void }) {
  useLayoutEffect(() => {
    action();
  }, [action]);
  return null;
}

function Card({ card, note, revision, wait, action }: CardProps) {
  const draft = useDraftRecovery({
    storageKey: card,
    value: { note },
    revision,
    dirty: note !== '',
    enabled: true,
    onRestore,
  });
  useLayoutEffect(() => {
    committedCard = card;
    currentDraft = draft;
  });
  wait?.();
  return action ? createElement(LayoutAction, { action }) : null;
}

function form(card: string, note = '', revision = 1, wait?: () => void, action?: () => void) {
  return createElement(
    Suspense,
    { fallback: null },
    createElement(Card, { card, note, revision, wait, action }),
  );
}

function render(card: string, note = '', revision = 1) {
  act(() => root.render(form(card, note, revision)));
  return currentDraft;
}

function putDraft(card: string, note: string) {
  entries.set(
    card,
    JSON.stringify({ version: 1, revision: 1, savedAt: Date.now(), value: { note } }),
  );
}

it.each(['markSaved', 'discard', 'restore'] as const)(
  'игнорирует прежнее действие %s после перехода A → B и возврата в A',
  (action) => {
    putDraft('a', 'Первая версия А');
    putDraft('b', 'Черновик Б');
    const first = render('a');
    expect(first.candidate?.value).toEqual({ note: 'Первая версия А' });
    const oldAction = first[action];

    for (const [card, note] of [
      ['b', 'Черновик Б'],
      ['a', 'Вторая версия А'],
    ] as const) {
      if (card === 'a') putDraft(card, note);
      const current = render(card);
      const original = entries.get(card);
      expect(current.candidate?.value).toEqual({ note });
      act(() => oldAction());
      expect(render(card)).toMatchObject({
        candidate: current.candidate,
        stale: false,
        persisted: false,
        saved: false,
        failed: false,
      });
      expect(entries.get(card)).toBe(original);
      expect(removeItem).not.toHaveBeenCalled();
      expect(onRestore).not.toHaveBeenCalled();
    }

    const returned = render('a');
    act(() => returned.restore());
    expect(onRestore).toHaveBeenCalledExactlyOnceWith({ note: 'Вторая версия А' });
  },
);

it.each(['markSaved', 'discard'] as const)(
  'сохраняет правки Б и принимает %s того же открытия после нового рендера',
  (action) => {
    const previous = render('a', 'Правка А');
    const current = render('b', 'Правка Б');
    act(() => previous[action]());
    expect(render('b', 'Правка Б')).toMatchObject({ persisted: true, saved: false, failed: false });
    expect(removeItem).not.toHaveBeenCalled();
    expect(parseDraft(entries.get('b') ?? null)?.value).toEqual({ note: 'Правка Б' });

    render('b', 'Дополнение');
    act(() => current[action]());
    expect(render('b', 'Дополнение')).toMatchObject({
      persisted: false,
      saved: action === 'markSaved',
      failed: false,
    });
    expect(entries.has('b')).toBe(false);
    expect(render('b', 'Следующая правка').persisted).toBe(true);
    expect(parseDraft(entries.get('b') ?? null)?.value).toEqual({ note: 'Следующая правка' });
  },
);

it('показывает ошибку удаления только при вызове актуального действия', () => {
  const previous = render('a', 'Правка А');
  const current = render('b', 'Правка Б');
  removeItem.mockImplementationOnce(() => {
    throw new Error('Хранилище недоступно');
  });
  act(() => previous.discard());
  expect(render('b', 'Правка Б').failed).toBe(false);
  act(() => current.discard());
  expect(render('b', 'Правка Б').failed).toBe(true);
  expect(entries.has('b')).toBe(true);
  expect(render('b', 'Новая правка').failed).toBe(false);
});

it('проверяет ревизию черновика после возврата к карточке', () => {
  putDraft('a', 'Исходный текст');
  const previous = render('a');
  render('b');
  const current = render('a', '', 2);
  expect(current.stale).toBe(true);
  act(() => previous.restore());
  act(() => current.restore());
  expect(onRestore).not.toHaveBeenCalled();
  expect(render('a', '', 2).candidate?.value).toEqual({ note: 'Исходный текст' });
  const matching = render('a', '', 1);
  act(() => matching.restore());
  expect(onRestore).toHaveBeenCalledWith({ note: 'Исходный текст' });
});

it('отклоняет восстановление А из дочернего layout-эффекта при открытии Б', () => {
  putDraft('a', 'Черновик А');
  putDraft('b', 'Черновик Б');
  const first = render('a');
  expect(first.candidate?.value).toEqual({ note: 'Черновик А' });
  const original = entries.get('b');
  const action = vi.fn(() => {
    expect(committedCard).toBe('a');
    first.restore();
  });

  act(() => root.render(form('b', '', 1, undefined, action)));
  expect(action).toHaveBeenCalledTimes(1);
  expect(committedCard).toBe('b');
  expect(onRestore).not.toHaveBeenCalled();
  expect(entries.get('b')).toBe(original);
  expect(currentDraft).toMatchObject({
    candidate: { value: { note: 'Черновик Б' } },
    stale: false,
    persisted: false,
    saved: false,
    failed: false,
  });
  act(() => first.restore());
  expect(onRestore).not.toHaveBeenCalled();
  act(() => currentDraft.restore());
  expect(onRestore).toHaveBeenCalledExactlyOnceWith({ note: 'Черновик Б' });
});

it.each(['markSaved', 'discard'] as const)(
  'учитывает новый текст при вызове %s из дочернего layout-эффекта той же карточки',
  (method) => {
    const first = render('a', 'X');
    expect(first.persisted).toBe(true);
    expect(parseDraft(entries.get('a') ?? null)?.value).toEqual({ note: 'X' });
    const action = vi.fn(() => {
      expect(currentDraft).toBe(first);
      first[method]();
    });

    act(() => root.render(form('a', 'Y', 1, undefined, action)));
    expect(action).toHaveBeenCalledTimes(1);
    expect(removeItem).toHaveBeenCalledExactlyOnceWith('a');
    expect(entries.has('a')).toBe(false);
    expect(currentDraft).toMatchObject({
      candidate: null,
      persisted: false,
      saved: method === 'markSaved',
      failed: false,
    });
    expect(render('a', 'Y').saved).toBe(method === 'markSaved');
    expect(entries.has('a')).toBe(false);
    expect(render('a', 'Z').persisted).toBe(true);
    expect(parseDraft(entries.get('a') ?? null)?.value).toEqual({ note: 'Z' });
  },
);

it.each([true, false])(
  'учитывает момент коммита Б при восстановлении А, вызов до коммита — %s',
  async (restoreBeforeCommit) => {
    putDraft('a', 'Черновик А');
    putDraft('b', 'Черновик Б');
    const first = render('a');
    expect(first.candidate?.value).toEqual({ note: 'Черновик А' });
    expect(first.stale).toBe(false);
    const restoreA = first.restore;
    let ready = false;
    let release!: () => void;
    const suspended = new Promise<void>((resolve) => {
      release = resolve;
    });
    const wait = vi.fn(() => {
      if (!ready) throw suspended;
    });

    await act(async () => {
      startTransition(() => root.render(form('b', '', 1, wait)));
    });
    expect(wait).toHaveBeenCalled();
    expect(committedCard).toBe('a');
    if (restoreBeforeCommit) {
      act(() => restoreA());
      expect(onRestore).toHaveBeenCalledExactlyOnceWith({ note: 'Черновик А' });
      expect(currentDraft.candidate).toBeNull();
      expect(committedCard).toBe('a');
    } else {
      expect(onRestore).not.toHaveBeenCalled();
    }

    await act(async () => {
      ready = true;
      release();
      await suspended;
    });
    expect(committedCard).toBe('b');
    expect(currentDraft.candidate?.value).toEqual({ note: 'Черновик Б' });
    const before = entries.get('b');
    act(() => restoreA());
    expect(onRestore).toHaveBeenCalledTimes(restoreBeforeCommit ? 1 : 0);
    expect(entries.get('b')).toBe(before);
    expect(currentDraft).toMatchObject({
      candidate: { value: { note: 'Черновик Б' } },
      stale: false,
      failed: false,
      saved: false,
      persisted: false,
    });
    act(() => currentDraft.restore());
    expect(onRestore).toHaveBeenLastCalledWith({ note: 'Черновик Б' });
  },
);
