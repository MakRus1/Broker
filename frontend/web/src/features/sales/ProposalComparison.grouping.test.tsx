import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { Inquiry, Proposal } from '../../shared/api/bff';
import { isoDate } from '../../shared/dates/calendar';
import { ProposalComparison } from './ProposalComparison';

type Line = Proposal['lines'][number];

const inquiry: Inquiry = {
  id: 'inquiry',
  organization_id: 'org',
  customer_id: 'customer',
  manager_subject: 'author',
  status: 'draft',
  number: 'ENQ-1',
  revision: 1,
  converting: false,
  route_segments: [
    { id: 'first', type: 'road' },
    { id: 'second', type: 'road' },
  ],
};

function amount(value: number) {
  return { net_minor: value, vat_minor: 0, total_minor: value };
}

function line(id: string, label: string, segment?: string, value = 10000): Line {
  return {
    input: {
      id,
      label_id: label,
      route_segment_id: segment,
      unit: 'transportation',
      quantity_milli: 1000,
      supplier_id: 'supplier-a',
      sale: { price_minor: value, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
      purchase: { price_minor: 5000, currency: 'RUB', price_mode: 'net', vat_mode: 'exempt' },
    },
    label_name: label,
    sale: amount(value),
    purchase: amount(5000),
  };
}

function proposal(id: string, lines: Line[]): Proposal {
  const total = { currency: 'RUB', sale: amount(10000), purchase: amount(5000) };
  return {
    input: {
      id,
      inquiry_id: inquiry.id,
      title: id,
      calculation_date: isoDate('2026-11-21'),
      lines: lines.map((entry) => entry.input),
    },
    lines,
    totals: [total],
    reporting: total,
    customer_name: 'Customer',
    inquiry_revision: 1,
    revision: 1,
    status: 'draft',
    reporting_currency: 'RUB',
    rates: [],
  };
}

function render(items: Proposal[]) {
  return renderToStaticMarkup(
    <ProposalComparison inquiry={inquiry} items={items} onOpen={() => {}} />,
  );
}

it.each([1, 48])('bounds grouping field reads per line with %i groups', (groups) => {
  const fields = new Set(['route_segment_id', 'label_id', 'unit', 'quantity_milli']);
  const reads: number[] = [];
  const items = ['A', 'B'].map((id) => {
    const lines = Array.from({ length: 48 }, (_, index) => {
      const entry = line(`${id}-${index}`, `service-${index % groups}`, 'first');
      const position = reads.push(0) - 1;
      entry.input = new Proxy(entry.input, {
        get(target, field, receiver) {
          if (fields.has(String(field))) reads[position]++;
          return Reflect.get(target, field, receiver);
        },
      });
      return entry;
    });
    return proposal(id, lines);
  });
  const html = render(items);
  expect(html.match(/class="proposal-comparison-service"/g)).toHaveLength(96);
  expect(Math.min(...reads)).toBeGreaterThanOrEqual(4);
  expect(Math.max(...reads)).toBeLessThanOrEqual(8);
});

it('keeps segment and group order, repeated lines, empty cells and original inputs', () => {
  const later = line('later', 'Freight', 'second');
  later.label_name = 'Second freight';
  const items = [
    proposal('A', [
      line('extra', 'Extra'),
      later,
      line('a1', 'Freight', 'first', 20000),
      line('a2', 'Freight', 'first'),
      line('customs', 'Customs', 'first'),
      line('a3', 'Freight', 'first'),
    ]),
    proposal('B', [
      line('b1', 'Freight', 'first'),
      line('b2', 'Freight', 'first', 20000),
      line('b3', 'Freight', 'first'),
      line('arrival', 'Arrival', 'first'),
    ]),
  ];
  const before = structuredClone({ items, inquiry });
  const html = render(items);
  const rows = html.split('</tr>').filter((row) => row.includes('proposal-comparison-service'));
  expect(rows.map((row) => row.match(/scope="row">([^<]+)/)?.[1])).toEqual([
    'Freight',
    'Customs',
    'Arrival',
    'Second freight',
    'Extra',
  ]);
  const [, left, right] = rows[0].split('<td>');
  expect(left).toMatch(/200,00 RUB.*100,00 RUB.*100,00 RUB/);
  expect(right).toMatch(/100,00 RUB.*200,00 RUB.*100,00 RUB/);
  expect(rows[0]).not.toContain('proposal-comparison-difference');
  expect(rows[1].split('<td>')[2]).toContain('Не включено');
  expect(rows[2].split('<td>')[1]).toContain('Не включено');
  expect(html.match(/Не включено/g)).toHaveLength(4);
  expect(html.match(/Есть различия/g)).toHaveLength(4);
  expect({ items, inquiry }).toEqual(before);
});

it.each(['supplier', 'sale currency', 'purchase currency', 'sale amount', 'purchase amount'])(
  'highlights a change in %s without modifying inputs',
  (change) => {
    const left = line('left', 'Freight');
    const right = line('right', 'Freight');
    if (change === 'supplier') right.input.supplier_id = 'supplier-b';
    if (change === 'sale currency') right.input.sale.currency = 'USD';
    if (change === 'purchase currency') right.input.purchase!.currency = 'USD';
    if (change === 'sale amount') right.sale = amount(10001);
    if (change === 'purchase amount') right.purchase = amount(5001);
    const items = [proposal('A', [left]), proposal('B', [right])];
    const before = structuredClone(items);
    const html = render(items);
    expect(html).toContain('<tr class="proposal-comparison-difference">');
    expect(html.match(/Есть различия/g)).toHaveLength(1);
    expect(html).not.toContain('Не включено');
    expect(items).toEqual(before);
  },
);
