import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select } from '../../shared/ui/Select';
import { GlobalSearch } from './GlobalSearch';
import type { SearchHit } from './searchSources';

const hooks = vi.hoisted(() => ({
  state: [] as unknown[],
  stateIndex: 0,
  effects: [] as { deps: readonly unknown[]; cleanup: void | (() => void) }[],
  effectIndex: 0,
  pendingEffects: [] as (() => void)[],
}));

const sources = vi.hoisted(() =>
  ['shipments', 'contracts', 'counterparties'].map((id) => ({
    id,
    label: `nav.${id}`,
    load: vi.fn(),
  })),
);

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState(initial?: unknown) {
      const index = hooks.stateIndex++;
      if (index >= hooks.state.length) hooks.state.push(initial);
      return [
        hooks.state[index],
        (value: unknown) => {
          hooks.state[index] = typeof value === 'function' ? value(hooks.state[index]) : value;
        },
      ];
    },
    useRef: () => ({ current: null }),
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const index = hooks.effectIndex++;
      const old = hooks.effects[index];
      if (old && deps.every((value, i) => Object.is(value, old.deps[i]))) return;
      hooks.pendingEffects.push(() => {
        old?.cleanup?.();
        hooks.effects[index] = { deps, cleanup: effect() };
      });
    },
  };
});

vi.mock('../../app/workspaceSections', () => ({ sectionForCard: () => ({ title: 'section' }) }));
vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));
vi.mock('../preferences/UserPreferences', () => ({ usePreferences: () => undefined }));
vi.mock('../registry/registryPreferences', () => ({
  preferenceKey: () => 'recent',
  useRegistryPreference: () => [[], vi.fn()],
}));
vi.mock('../../shared/ui/Dialog', () => ({ Dialog: () => null }));
vi.mock('../../shared/ui/Select', () => ({ Select: () => null }));
vi.mock('./searchSources', () => ({ permittedSources: () => sources, searchRequest: vi.fn() }));

const session = { subject: 'user', permissions: [] } as unknown as Parameters<
  typeof GlobalSearch
>[0]['session'];
const tabs = [{ id: 'tab', route: '/shipments/tab', title: 'Recent card' }] as Parameters<
  typeof GlobalSearch
>[0]['tabs'];
const destination = { hash: '' };

interface ElementProps {
  children?: ReactNode;
  className?: string;
  'aria-busy'?: boolean;
  onChange?: (event: { target: { value: string } }) => void;
  onKeyDown?: (event: { key: string; preventDefault: () => void }) => void;
  onClick?: () => void;
  onMouseEnter?: () => void;
}

function elements(node: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<ElementProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

function render() {
  hooks.stateIndex = 0;
  hooks.effectIndex = 0;
  const tree = elements(GlobalSearch({ session, tabs, route: '/none' }));
  hooks.pendingEffects.splice(0).forEach((effect) => effect());
  return tree;
}

function hit(route: string): SearchHit {
  return { id: route, route, title: route, detail: 'Card' };
}

function deferSource(index: number) {
  let resolve!: (hits: SearchHit[]) => void;
  let reject!: () => void;
  const response = new Promise<SearchHit[]>((accept, fail) => {
    resolve = accept;
    reject = () => fail(new Error('Source unavailable'));
  });
  sources[index].load.mockReturnValueOnce(response);
  return { resolve, reject };
}

function changeQuery(value: string) {
  render().find((element) => element.type === 'input')!.props.onChange!({ target: { value } });
  render();
}

function press(key: string) {
  render().find((element) => element.type === 'input')!.props.onKeyDown!({
    key,
    preventDefault: vi.fn(),
  });
}

function cards(tree = render()) {
  return tree.filter((element) => element.props.className?.startsWith('search-hit'));
}

function title(card: ReactElement<ElementProps>) {
  return elements(card).find((element) => element.type === 'strong')!.props.children;
}

function activeCard() {
  return title(cards().find((element) => element.props.className === 'search-hit active')!);
}

describe('GlobalSearch result selection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    destination.hash = '';
    vi.stubGlobal('location', destination);
    hooks.state = [];
    hooks.effects = [];
    sources.forEach((source) => source.load.mockReset().mockResolvedValue([]));
    render().find((element) => element.props.className === 'global-search-trigger')!.props
      .onClick!();
  });

  afterEach(() => {
    hooks.effects.forEach(({ cleanup }) => cleanup?.());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(['keyboard', 'pointer'])(
    'keeps the %s selection as earlier results arrive',
    async (mode) => {
      const earlier = deferSource(0);
      const later = deferSource(1);
      const unavailable = deferSource(2);
      changeQuery('AB');
      await vi.advanceTimersByTimeAsync(250);
      later.resolve([hit('/contracts/1'), hit('/contracts/2')]);
      await vi.advanceTimersByTimeAsync(0);
      expect(render().some((element) => element.props['aria-busy'] === true)).toBe(true);
      expect(activeCard()).toBe('/contracts/1');

      if (mode === 'keyboard') press('ArrowDown');
      else cards()[1].props.onMouseEnter!();
      expect(activeCard()).toBe('/contracts/2');

      earlier.resolve([hit('/shipments/1')]);
      unavailable.reject();
      await vi.advanceTimersByTimeAsync(0);
      const tree = render();
      expect(cards(tree).map(title)).toEqual(['/shipments/1', '/contracts/1', '/contracts/2']);
      expect(tree.some((element) => element.props.children === 'search.failed')).toBe(true);
      expect(tree.some((element) => element.props['aria-busy'] === false)).toBe(true);
      expect(activeCard()).toBe('/contracts/2');

      if (mode === 'keyboard') {
        press('ArrowDown');
        expect(activeCard()).toBe('/shipments/1');
        press('ArrowUp');
        expect(activeCard()).toBe('/contracts/2');
        press('ArrowUp');
        expect(activeCard()).toBe('/contracts/1');
        press('ArrowDown');
        expect(activeCard()).toBe('/contracts/2');
      }
      press('Enter');
      expect(destination.hash).toBe('/contracts/2');
    },
  );

  it('resets selection for a new query or type and ignores superseded and closed requests', async () => {
    const superseded = deferSource(0);
    sources[1].load.mockResolvedValue([hit('/contracts/1'), hit('/contracts/2')]);
    changeQuery('AB');
    await vi.advanceTimersByTimeAsync(250);
    press('ArrowDown');
    expect(activeCard()).toBe('/contracts/2');

    changeQuery('CD');
    await vi.advanceTimersByTimeAsync(250);
    superseded.resolve([hit('/shipments/old')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(cards().map(title)).toEqual(['/contracts/1', '/contracts/2']);
    expect(activeCard()).toBe('/contracts/1');

    press('ArrowDown');
    const select = render().find((element) => element.type === Select) as unknown as ReactElement<{
      onChange: (value: string) => void;
    }>;
    select.props.onChange('contracts');
    render();
    await vi.advanceTimersByTimeAsync(250);
    expect(activeCard()).toBe('/contracts/1');

    const closed = deferSource(1);
    changeQuery('EF');
    await vi.advanceTimersByTimeAsync(250);
    const dialog = render().find(
      (element) => 'onClose' in element.props,
    ) as unknown as ReactElement<{
      onClose: () => void;
    }>;
    dialog.props.onClose();
    expect(cards()).toEqual([]);
    render().find((element) => element.props.className === 'global-search-trigger')!.props
      .onClick!();
    expect(activeCard()).toBe('Recent card');
    expect(render().some((element) => element.props.children === 'search.minimum')).toBe(true);

    sources[1].load.mockResolvedValueOnce([hit('/contracts/current')]);
    changeQuery('GH');
    await vi.advanceTimersByTimeAsync(250);
    expect(cards().map(title)).toEqual(['/contracts/current']);

    closed.resolve([hit('/contracts/old')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(cards().map(title)).toEqual(['/contracts/current']);
    expect(activeCard()).toBe('/contracts/current');
  });
});
