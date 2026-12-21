import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { IsoDateInput } from '../../shared/dates/DateInput';
import { isoDate } from '../../shared/dates/calendar';
import { RouteEditorFields } from './RouteEditor';

type EditorProps = ComponentProps<typeof RouteEditorFields>;

vi.mock('../../shared/dates/DateInput', () => ({ IsoDateInput: vi.fn(() => null) }));
vi.mock('../counterparties/CustomerSelect', () => ({ CustomerSelect: () => null }));
vi.mock('./RoadFields', () => ({ RoadFields: () => null }));
vi.mock('./RailFields', () => ({ RailFields: () => null }));
vi.mock('./TransportationRouteHeading', () => ({ TransportationRouteHeading: () => null }));

function renderRoute(
  route_segments: EditorProps['initial']['route_segments'],
  segments: EditorProps['segments'],
  onChange: EditorProps['onChange'] = vi.fn(),
) {
  return renderToStaticMarkup(
    createElement(RouteEditorFields, {
      initial: { shipment_id: 'shipment', route_segments },
      session: {} as EditorProps['session'],
      customers: [],
      segments,
      onChange,
    }),
  );
}

it('keeps inherited details and current edits when stages are reordered or added', () => {
  const original: EditorProps['initial']['route_segments'] = [
    { id: 'sea', mode: 'sea', sea: { vessel: 'Волна' } },
    { id: 'sea', mode: 'sea', sea: { vessel: 'Дубликат' } },
    {
      id: 'road',
      mode: 'international_road',
      plan: { origin_name: 'Псков', destination_name: 'Тверь', origin_address: 'Склад' },
    },
    { id: 'air', mode: 'air', air: { flight_number: 'Рейс 42' } },
  ];
  const date = isoDate('2025-03-10');
  const current: EditorProps['segments'] = [
    { id: 'air', mode: 'air' },
    {
      id: 'added',
      mode: 'sea',
      sea: { vessel: 'Маяк' },
      plan: { origin_name: 'Выборг', destination_name: 'Кронштадт' },
    },
    { id: 'road', mode: 'international_road' },
    { id: 'sea', mode: 'sea', sea_unloading_date: date },
  ];
  for (const stage of [...original, ...current]) Object.freeze(stage);
  Object.freeze(original);
  Object.freeze(current);

  const onChange = vi.fn<EditorProps['onChange']>();
  const dateInput = vi.mocked(IsoDateInput);
  dateInput.mockClear();
  const html = renderRoute(original, current, onChange);
  const stages = html.split('<details').slice(1);
  expect(stages).toHaveLength(4);
  expect(stages[0]).toContain('Рейс 42');
  expect(stages[1]).toContain('Маяк');
  expect(stages[1]).toContain('Выборг → Кронштадт');
  expect(stages[2]).toContain('Псков → Тверь');
  expect(stages[2]).toContain('Склад');
  expect(stages[3]).toContain('Волна');
  expect(html).not.toContain('Дубликат');

  const editedDate = isoDate('2025-03-11');
  expect(dateInput.mock.calls[1][0].value).toBe(date);
  dateInput.mock.calls[1][0].onChange(editedDate);
  expect(onChange).toHaveBeenCalledExactlyOnceWith([
    ...current.slice(0, 3),
    { ...current[3], sea_unloading_date: editedDate },
  ]);
  expect(current[3].sea_unloading_date).toBe(date);
  expect(renderRoute(original.slice(1), current)).toContain('Дубликат');
});

it('reads each original stage ID once per render even when current stages have no match', () => {
  let originalIdReads = 0;
  const count = 80;
  const original: EditorProps['initial']['route_segments'] = Array.from(
    { length: count },
    (_, index) => ({
      get id() {
        originalIdReads += 1;
        return `original-${index}`;
      },
      mode: 'air',
    }),
  );
  const current: EditorProps['segments'] = Array.from({ length: count }, (_, index) => ({
    id: `current-${index}`,
    mode: 'air',
  }));

  renderRoute(original, current);
  expect(originalIdReads).toBe(count);
});
