import { expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Dialog } from './Dialog';
import { Select, selectKeyAction } from './Select';

vi.mock('../../features/localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));

it.each(['ArrowDown', 'ArrowUp'])('%s открывает список без сдвига от текущего выбора', (key) => {
  expect(selectKeyAction(key, false, 0, 50)).toBe('open');
  expect(selectKeyAction(key, true, 39, 50)).toBe(key === 'ArrowDown' ? 40 : 38);
  expect(selectKeyAction(key, true, -1, 0)).toBe(-1);
});
it('стрелки переходят через границы выдачи', () => {
  expect(selectKeyAction('ArrowDown', true, 4, 5)).toBe(0);
  expect(selectKeyAction('ArrowUp', true, 0, 5)).toBe(4);
});
it('только открытый список перехватывает Escape у диалога и Enter у кнопки', () => {
  expect(selectKeyAction('Escape', true, 0, 1)).toBe('close');
  expect(selectKeyAction('Escape', false, 0, 1)).toBeUndefined();
  expect(selectKeyAction('Enter', true, 0, 1)).toBe('choose');
  expect(selectKeyAction('Enter', false, 0, 1)).toBeUndefined();
  expect(selectKeyAction('Tab', true, 0, 1)).toBeUndefined();
});

// В Vitest нет DOM. События доставляем делегированным обработчикам React
// в контейнерах порталов Dialog и Select.
class TestElement extends EventTarget {
  nodeType = 1;
  ownerDocument = testDocument;
  parentNode: TestElement | null = null;
  children: TestElement[] = [];
  attributes = new Map<string, string>();
  style = {};
  textContent = '';
  constructor(public tagName: string) {
    super();
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  appendChild(child: TestElement) {
    child.parentNode = this;
    this.children.push(child);
  }
  removeChild(child: TestElement) {
    this.children = this.children.filter((x) => x !== child);
    child.parentNode = null;
  }
  closest(tag: string): TestElement | null {
    return this.tagName === tag ? this : (this.parentNode?.closest(tag) ?? null);
  }
  focus() {
    testDocument.activeElement = this;
  }
  getBoundingClientRect() {
    return { top: 0, bottom: 0, width: 160, left: 0 };
  }
  showModal() {}
  close() {}
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  all(): TestElement[] {
    return [this, ...this.children.flatMap((x) => x.all())];
  }
}
const testDocument = Object.assign(new EventTarget(), {
  nodeType: 9,
  activeElement: null as TestElement | null,
  createElement: (tag: string): TestElement => new TestElement(tag),
  createElementNS: (_: string, tag: string): TestElement => new TestElement(tag),
});

it('в диалоге выбирает активный пункт, оставляет пустой список и закрывается раньше диалога', async () => {
  const body = new TestElement('body');
  const doc = Object.assign(testDocument, { body });
  vi.stubGlobal('document', doc);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      document: doc,
      HTMLIFrameElement: class {},
      innerHeight: 800,
    }),
  );
  vi.stubGlobal('HTMLElement', TestElement);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(new TestElement('div') as unknown as HTMLElement);
  const change = vi.fn(),
    close = vi.fn(),
    outerKey = vi.fn();
  const options = ['А', 'Б', 'В'].map((value) => ({ value, label: value }));
  async function render(items: typeof options) {
    await act(async () =>
      root.render(
        <Dialog title="Проверка" onClose={close}>
          <div onKeyDown={outerKey}>
            <Select label="Поле" value="Б" searchable options={items} onChange={change} />
          </div>
        </Dialog>,
      ),
    );
  }
  try {
    await render(options);
    const dialog = body.children[0];
    const trigger = dialog.all().find((x) => x.attributes.get('role') === 'combobox')!;
    async function press(key: string) {
      const target = doc.activeElement;
      const event = new Event('keydown', { bubbles: true, cancelable: true });
      Object.defineProperties(event, { target: { value: target }, key: { value: key } });
      await act(async () => {
        (target === trigger ? body : dialog).dispatchEvent(event);
        // Браузер посылает cancel только при необработанном Escape.
        if (key === 'Escape' && !event.defaultPrevented)
          dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      });
    }
    function checkActive(label: string) {
      const active = dialog
        .all()
        .find((x) => x.attributes.get('role') === 'option' && x.textContent === label)!;
      expect(active.attributes.get('id')).toBeTruthy();
      expect(doc.activeElement?.attributes.get('aria-activedescendant')).toBe(
        active.attributes.get('id'),
      );
    }
    trigger.focus();
    await press('ArrowDown');
    expect(doc.activeElement?.tagName).toBe('input');
    checkActive('Б');
    await press('ArrowDown');
    checkActive('В');
    await press('Enter');
    expect(change).toHaveBeenCalledExactlyOnceWith('В');
    expect(doc.activeElement).toBe(trigger);
    expect(trigger.attributes.get('aria-expanded')).toBe('false');
    await press('ArrowUp');
    checkActive('Б');
    await render([]);
    await press('ArrowDown');
    expect(doc.activeElement?.attributes.has('aria-activedescendant')).toBe(false);
    await press('Enter');
    expect(change).toHaveBeenCalledTimes(1);
    expect(trigger.attributes.get('aria-expanded')).toBe('true');
    outerKey.mockClear();
    await press('Escape');
    expect(outerKey).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(trigger.attributes.get('aria-expanded')).toBe('false');
    expect(doc.activeElement).toBe(trigger);
    await press('Escape');
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
