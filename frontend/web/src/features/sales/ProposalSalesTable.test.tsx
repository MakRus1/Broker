import type { ProposalLine, ProposalPrice } from '../../shared/api/bff';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { formatFixed, inputFixed } from '../finance/services/serviceCharges';
import { proposalAmounts } from './proposalAmounts';
import { ProposalSalesTable } from './ProposalSalesTable';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    locale: 'en-US',
    translate: (key: string, values?: { currency?: string; service?: string }) =>
      [key, values?.currency ?? values?.service].filter(Boolean).join(' '),
  }),
}));

vi.mock('./proposalAmounts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./proposalAmounts')>();
  return { ...actual, proposalAmounts: vi.fn(actual.proposalAmounts) };
});

const purchase: ProposalPrice = {
  price_minor: 101,
  currency: 'RUB',
  price_mode: 'net',
  vat_mode: 'exempt',
};
const line: ProposalLine = {
  id: 'freight',
  label_id: 'freight',
  unit: 'container',
  quantity_milli: 1500,
  purchase,
  sale: {
    price_minor: 100,
    currency: 'RUB',
    price_mode: 'gross',
    vat_mode: 'rate',
    vat_rate_basis_points: 2000,
  },
};

function tableElement(lines: ProposalLine[]) {
  return (
    <ProposalSalesTable
      lines={lines}
      name={(value) => value.id}
      onChange={() => {}}
      onDetails={() => {}}
      onRemove={() => {}}
    />
  );
}

it('вычисляет каждую продажу и закупку один раз и сохраняет строки и валютные итоги', () => {
  const usdSale = { ...line.sale, currency: 'USD' };
  const lines: ProposalLine[] = [
    { ...line, id: 'missing', sale: usdSale, purchase: undefined },
    line,
    { ...line, id: 'zero-purchase', purchase: { ...purchase, price_minor: 0 } },
    { ...line, id: 'zero-sale', sale: { ...line.sale, price_minor: 0 } },
    { ...line, id: 'mixed', sale: usdSale, purchase: { ...purchase, currency: 'EUR' } },
  ];
  vi.mocked(proposalAmounts).mockClear();
  const html = renderToStaticMarkup(tableElement(lines));

  expect(vi.mocked(proposalAmounts).mock.calls).toEqual(
    lines.flatMap(({ quantity_milli, sale, purchase }) => [
      [quantity_milli, sale],
      ...(purchase ? [[quantity_milli, purchase]] : []),
    ]),
  );

  const body = html.split('<tbody>')[1].split('</tbody>')[0];
  const [missing, loss, zeroPurchase, zeroSale, mixed] = body.split('</tr>');
  expect(missing).toContain('proposal.profitNeedsPurchaseShort');
  expect(missing).toContain('disabled=""');
  expect(loss).toContain('data-loss="true"');
  expect(loss).toContain(`${formatFixed(152n, 2)}<small>RUB</small>`);
  expect(loss).toContain(`${formatFixed(125n, 2)}<small>RUB</small>`);
  expect(loss).toContain(`${formatFixed(-27n, 2)}<small>RUB</small>`);
  expect(loss).toContain(`value="${inputFixed(-1776, 2)}"`);
  expect(loss).not.toContain('disabled=""');
  expect(loss).toContain('<td>-21.6%</td>');
  expect(zeroPurchase).toContain('disabled=""');
  expect(zeroPurchase).toContain('<td>100%</td>');
  expect(zeroSale).toContain(`value="${inputFixed(-10000, 2)}"`);
  expect(zeroSale).not.toContain('disabled=""');
  expect(zeroSale).toContain('<td>—</td>');
  expect(mixed).toContain('proposal.afterCalculation');
  expect(mixed).toContain('disabled=""');
  expect(html).toContain('proposal.lossHint');

  // Цена остаётся доступной даже в строках, где наценку вычислить нельзя.
  for (const row of [missing, zeroPurchase, mixed]) {
    const inputs = row.match(/<input\b[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).not.toContain('disabled=""');
    expect(inputs[1]).toContain('disabled=""');
    expect(inputs[1]).toContain('value=""');
  }

  const footer = html.split('<tfoot>')[1].split('</tfoot>')[0];
  const currencies = Array.from(
    footer.matchAll(/proposal\.currencyTotal ([A-Z]{3})/g),
    (m) => m[1],
  );
  const totals = Array.from(
    footer.matchAll(/<td class="proposal-money">([^<]+)<\/td>/g),
    (m) => m[1],
  );
  expect(currencies).toEqual(['EUR', 'RUB', 'USD']);
  expect(totals).toEqual([
    formatFixed(152n, 2),
    formatFixed(0n, 2),
    '—',
    formatFixed(304n, 2),
    formatFixed(250n, 2),
    formatFixed(-54n, 2),
    formatFixed(0n, 2),
    formatFixed(250n, 2),
    '—',
  ]);
});

// Минимальные узлы для клиентского рендеринга React в среде Vitest без браузера.
// Состоянием полей, обновлением дерева и выполнением эффектов управляет React DOM.
class TableNode {
  readonly tagName: string;
  readonly nodeType: number;
  readonly children: TableNode[] = [];
  readonly ownerDocument = tableDocument;
  nodeValue = '';
  value = '';

  constructor(tagName: string, text = '') {
    this.tagName = tagName;
    this.nodeType = tagName === '#text' ? 3 : 1;
    this.nodeValue = text;
  }

  get nodeName() {
    return this.tagName;
  }

  get textContent(): string {
    return this.nodeValue + this.children.map((child) => child.textContent).join('');
  }

  set textContent(text: string) {
    this.children.length = 0;
    this.nodeValue = text;
  }

  appendChild(child: TableNode) {
    this.children.push(child);
    return child;
  }

  removeChild(child: TableNode) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error('Удаляемый узел отсутствует');
    this.children.splice(index, 1);
    return child;
  }

  child(tagName: string): TableNode {
    const element = this.children.find((node) => node.tagName === tagName);
    if (!element) throw new Error(`Внутри ${this.tagName} отсутствует ${tagName}`);
    return element;
  }

  addEventListener() {}
  removeEventListener() {}
  setAttribute() {}
  removeAttribute() {}
  setCustomValidity() {}
}

const tableDocument = {
  nodeType: 9,
  addEventListener() {},
  removeEventListener() {},
  createElement(tag: string): TableNode {
    return new TableNode(tag.toUpperCase());
  },
  createTextNode(text: string): TableNode {
    return new TableNode('#text', text);
  },
};

it('обновляет суммы и поле наценки одной смонтированной строки после изменения количества, цены и НДС', async () => {
  const quantityEdit = { ...line, quantity_milli: 2000 };
  const priceEdit = { ...quantityEdit, sale: { ...line.sale, price_minor: 150 } };
  const vatEdit = { ...priceEdit, sale: { ...priceEdit.sale, vat_rate_basis_points: 2500 } };
  const cases = [
    {
      input: line,
      purchaseNet: 152n,
      saleNet: 125n,
      profit: -27n,
      markup: -1776,
      margin: '-21.6%',
    },
    {
      input: quantityEdit,
      purchaseNet: 202n,
      saleNet: 167n,
      profit: -35n,
      markup: -1733,
      margin: '-20.96%',
    },
    {
      input: priceEdit,
      purchaseNet: 202n,
      saleNet: 250n,
      profit: 48n,
      markup: 2376,
      margin: '19.2%',
    },
    {
      input: vatEdit,
      purchaseNet: 202n,
      saleNet: 240n,
      profit: 38n,
      markup: 1881,
      margin: '15.83%',
    },
  ];

  vi.stubGlobal('window', { document: tableDocument, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    const container = tableDocument.createElement('div');
    const root = createRoot(container as unknown as HTMLElement);
    let mountedTable: TableNode | undefined;
    let mountedRow: TableNode | undefined;
    let mountedMarkup: TableNode | undefined;
    try {
      for (const { input, purchaseNet, saleNet, profit, markup, margin } of cases) {
        vi.mocked(proposalAmounts).mockClear();
        await act(async () => {
          root.render(tableElement([input]));
        });
        expect(vi.mocked(proposalAmounts).mock.calls).toEqual([
          [input.quantity_milli, input.sale],
          [input.quantity_milli, input.purchase],
        ]);

        const section = container.child('SECTION');
        const table = section.child('DIV').child('TABLE');
        const row = table.child('TBODY').child('TR');
        const cells = row.children;
        const markupField = cells[4].child('LABEL').child('INPUT');
        mountedTable ??= table;
        mountedRow ??= row;
        mountedMarkup ??= markupField;
        expect(table).toBe(mountedTable);
        expect(row).toBe(mountedRow);
        expect(markupField).toBe(mountedMarkup);
        expect(cells[0].child('BUTTON').textContent).toBe(line.id);
        const quantity = formatFixed(input.quantity_milli, 3);
        expect(cells[1].textContent).toBe(`${quantity}registryValue.unit.${input.unit}`);
        expect(cells[2].textContent).toBe(`${formatFixed(purchaseNet, 2)}RUB`);
        expect(cells[3].child('DIV').child('LABEL').child('INPUT').value).toBe(
          inputFixed(input.sale.price_minor, 2),
        );
        expect(markupField.value).toBe(inputFixed(markup, 2));
        expect(cells[5].textContent).toBe(`${formatFixed(saleNet, 2)}RUB`);
        expect(cells[6].textContent).toBe(`${formatFixed(profit, 2)}RUB`);
        expect(cells[7].textContent).toBe(margin);
        expect(section.textContent.includes('proposal.lossHint')).toBe(profit < 0n);

        const footer = table.child('TFOOT');
        expect(footer.children).toHaveLength(1);
        expect(footer.child('TR').children.map((cell) => cell.textContent)).toEqual([
          'proposal.currencyTotal RUB',
          formatFixed(purchaseNet, 2),
          '',
          formatFixed(saleNet, 2),
          formatFixed(profit, 2),
          '',
        ]);
      }
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
