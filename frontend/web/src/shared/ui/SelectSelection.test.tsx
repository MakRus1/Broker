import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Select } from './Select';

vi.mock('../../features/localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));

it('находит выбранный вариант один раз и использует первое совпадение', () => {
  const reads: string[] = [];
  const option = (value: string, label: string) => ({
    get value() {
      reads.push(value);
      return value;
    },
    label,
  });
  const options = [option('a', 'Первый'), option('b', 'Выбранный'), option('b', 'Повтор')];
  const render = (value: string, selectedLabel?: string) =>
    renderToStaticMarkup(
      <Select
        label="Поле"
        value={value}
        options={options}
        onChange={() => {}}
        selectedLabel={selectedLabel}
      />,
    );

  const selected = render('b');
  expect(reads).toEqual(['a', 'b']);
  expect(selected).toContain('title="Выбранный"');
  expect(selected).toContain('>Выбранный</span>');

  reads.length = 0;
  const custom = render('b', 'Особая подпись');
  expect(reads).toEqual(['a', 'b']);
  expect(custom).toContain('title="Выбранный"');
  expect(custom).toContain('>Особая подпись</span>');

  reads.length = 0;
  const unknown = render('c');
  expect(reads).toEqual(['a', 'b', 'b']);
  expect(unknown).toContain('>ui.notSelected</span>');
  expect(unknown).not.toContain('title=');
});

it('обновляет подпись и подсказку при замене вариантов в том же экземпляре', () => {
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
    createElementNS: (_namespace: string, tag: string): ElementStub => new ElementStub(tag),
  };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', { document: documentStub, HTMLIFrameElement: class {} });
  const container = new ElementStub('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  const render = (options: { value: string; label: string }[]) =>
    act(() => root.render(<Select label="Поле" value="b" options={options} onChange={() => {}} />));
  const check = (label: string) => {
    const selected = container.children[0].children[1].children[0];
    expect(selected.textContent).toBe(label);
    expect(selected.attributes.get('title')).toBe(label);
  };
  try {
    render([{ value: 'b', label: 'Выбранный' }]);
    check('Выбранный');
    render([{ value: 'b', label: 'Новый вариант' }]);
    check('Новый вариант');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
