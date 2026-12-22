import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { RegistryFilterToolbar, type ColumnFilterController } from './RegistryColumnFilters';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    locale: 'en',
    translate: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
      translate('en', key, values),
  }),
}));

it('сопоставляет фильтры широкого реестра без повторного обхода полей', () => {
  let idReads = 0;
  const fieldCount = 512;
  const fields: ColumnFilterController['fields'] = Array.from(
    { length: fieldCount },
    (_, index) => ({
      get id() {
        idReads += 1;
        return `amount-${index}`;
      },
      label: `Amount ${index}`,
      kind: 'money',
      sortable: true,
      scale: 2,
      currency_field: 'currency',
      case_insensitive: false,
    }),
  );
  const filters: ColumnFilterController['filters'] = Array.from({ length: 64 }, (_, index) => ({
    field: `amount-${fieldCount - 1 - index}`,
    money: [{ currency: 'RUB', number: { op: 'eq', value: 125 } }],
  }));
  const sort = filters[0].field;
  fields.push({ ...fields[fieldCount - 1], label: 'Duplicate amount', scale: 0 });
  filters.unshift({ field: 'unknown', values: ['raw'], labels: { raw: 'Custom value' } });
  idReads = 0;

  const html = renderToStaticMarkup(
    <RegistryFilterToolbar
      controller={{
        fields,
        filters,
        sort,
        descending: true,
        failure: '',
        change: () => {},
        order: () => {},
        values: async () => ({ values: [] }),
      }}
      hidden={new Set()}
      onOpen={() => {}}
    />,
  );

  expect(idReads).toBeLessThanOrEqual(fields.length + filters.length);
  expect(html).toContain('title="Custom value">unknown: Custom value</button>');
  expect(html).toContain('title="RUB = 1.25">Amount 511: RUB = 1.25</button>');
  expect(html.indexOf('unknown: Custom value')).toBeLessThan(html.indexOf('Amount 511: RUB'));
  expect(html).toContain(
    `aria-label="${translate('en', 'filter.resetOne', { field: 'unknown' })}"`,
  );
  expect(html).toContain(
    `aria-label="${translate('en', 'filter.resetOne', { field: 'Amount 511' })}"`,
  );
  expect(html).toContain(`${translate('en', 'filter.order')} Amount 511 ↓</span>`);
  expect(html).not.toContain('Duplicate amount');
});

// ReactDOM делегирует клики контейнеру. Минимальный DOM нужен только для обработчиков.
class ToolbarNode {
  ownerDocument = toolbarDocument;
  children: ToolbarNode[] = [];
  attributes = new Map<string, string>();
  clicks: Array<(event: { target: ToolbarNode; type: string }) => void> = [];
  constructor(
    readonly tagName: string,
    readonly nodeType = 1,
  ) {}
  addEventListener(type: string, listener: (event: { target: ToolbarNode; type: string }) => void) {
    if (type === 'click') this.clicks.push(listener);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  appendChild(child: ToolbarNode) {
    this.children.push(child);
  }
  removeChild(child: ToolbarNode) {
    this.children.splice(this.children.indexOf(child), 1);
  }
  buttons(): ToolbarNode[] {
    return this.tagName === 'BUTTON' ? [this] : this.children.flatMap((child) => child.buttons());
  }
}
const toolbarDocument = {
  nodeType: 9,
  addEventListener() {},
  createElement: (tag: string): ToolbarNode => new ToolbarNode(tag.toUpperCase()),
  createTextNode: (): ToolbarNode => new ToolbarNode('#text', 3),
};

it('кнопки удаляют только свой фильтр и сохраняют порядок остальных', () => {
  vi.stubGlobal('document', toolbarDocument);
  vi.stubGlobal('window', { document: toolbarDocument, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = new ToolbarNode('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  const change = vi.fn();
  const filters: ColumnFilterController['filters'] = [
    { field: 'missing', values: ['raw'] },
    { field: 'amount', money: [{ currency: 'RUB', number: { op: 'eq', value: 125 } }] },
    { field: 'other', values: ['raw'] },
  ];
  const amount: ColumnFilterController['fields'][number] = {
    id: 'amount',
    label: 'Amount',
    kind: 'money',
    scale: 2,
    sortable: true,
    currency_field: 'currency',
    case_insensitive: false,
  };
  try {
    act(() =>
      root.render(
        <RegistryFilterToolbar
          controller={{
            fields: [amount, { ...amount, label: 'Duplicate', scale: 0 }],
            filters,
            sort: '',
            descending: false,
            failure: '',
            change,
            order: vi.fn(),
            values: async () => ({ values: [] }),
          }}
          hidden={new Set(['amount'])}
          onOpen={vi.fn()}
        />,
      ),
    );
    const resets = container.buttons().filter((button) => button.attributes.has('aria-label'));
    expect(resets.map((button) => button.attributes.get('aria-label'))).toEqual(
      ['missing', 'Amount', 'other'].map((field) => translate('en', 'filter.resetOne', { field })),
    );
    for (const [index, target] of resets.entries()) {
      act(() => {
        for (const click of container.clicks) click({ type: 'click', target });
      });
      expect(change).toHaveBeenNthCalledWith(
        index + 1,
        filters.filter((_, i) => i !== index),
      );
    }
    expect(change).toHaveBeenCalledTimes(filters.length);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
