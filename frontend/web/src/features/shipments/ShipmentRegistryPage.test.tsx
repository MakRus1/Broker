import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { requestSchemas } from '../../shared/api/generated/bffSchemas';
import type {
  Shipment,
  LogisticsShipmentRouteSegment,
  TransportLocation,
} from '../../shared/api/bff';
import { RegistryTable } from '../registry/RegistryTable';
import { restoreColumns } from '../registry/registryPreferences';
import { compactRouteLabel, RegistryRoute } from '../routes/RegistryRoute';
import {
  shipmentRegistryColumns,
  shipmentRoutePoints,
  ShipmentStatus,
} from './ShipmentRegistryPage';

const sea = {
  id: 'sea',
  type: 'sea',
  ...shipmentRoutePoints(
    {
      sea: { pol: { name: 'Шанхай' }, pod: { name: 'Владивосток' } },
      plan: { origin_name: 'План А', destination_name: 'План Б' },
    },
    '—',
  ),
};
const road = {
  id: 'road',
  type: 'road',
  ...shipmentRoutePoints({ plan: { origin_name: 'Владивосток', destination_name: 'Москва' } }, '—'),
};

it('показывает П-4821 одной кнопкой с общей точкой стыка без повторения', () => {
  const html = renderToStaticMarkup(<RegistryRoute compact segments={[sea, road]} />);
  expect(html).toContain('Шанхай → Владивосток → Москва');
  expect(html).toContain('<button type="button"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('План');
  expect(html).not.toContain('registry-route-leg');
  expect(html).not.toContain('<details');
});

it('берёт аэропорт перед планом и использует план отдельно для каждого пропуска', () => {
  const points = shipmentRoutePoints(
    {
      air: { origin_airport: { name: 'Пулково' } },
      plan: { origin_name: 'Другой пункт', destination_name: 'Казань' },
    },
    '—',
  );
  expect(points.direction).toBe('Пулково → Казань');
  expect(shipmentRoutePoints({}, 'Нет пункта').direction).toBe('Нет пункта → Нет пункта');
});

it('не соединяет разрывы и неизвестные точки и не разбирает стрелки в названии', () => {
  const air = {
    id: 'air',
    type: 'air',
    ...shipmentRoutePoints({ plan: { origin_name: 'А → Б', destination_name: 'В' } }, '—'),
  };
  expect(compactRouteLabel([sea, air])).toBe('Шанхай → Владивосток · А → Б → В');
  const missing = { ...sea, ...shipmentRoutePoints({}, '—') };
  expect(compactRouteLabel([missing, missing])).toBe('— → — · — → —');
});

it('сохраняет подтверждённый стык при отсутствии конца второго участка', () => {
  const first = {
    id: 'first',
    type: 'road',
    ...shipmentRoutePoints({ plan: { origin_name: 'А', destination_name: 'Б' } }, 'Нет пункта'),
  };
  const second = {
    id: 'second',
    type: 'road',
    ...shipmentRoutePoints({ plan: { origin_name: 'Б' } }, 'Нет пункта'),
  };
  expect(compactRouteLabel([first, second])).toBe('А → Б → Нет пункта');
  expect(compactRouteLabel([second, first])).toBe('Б → Нет пункта · А → Б');
  const html = renderToStaticMarkup(<RegistryRoute compact segments={[first, second]} />);
  expect(html).toContain('А → Б → Нет пункта');
  expect(html).not.toContain('Б · Б');
  const translated = {
    ...second,
    ...shipmentRoutePoints({ plan: { origin_name: 'Б' } }, 'Not specified'),
  };
  expect(compactRouteLabel([first, translated])).toBe('А → Б → Not specified');
});

it('различает одноимённые порты по коду и стране в обоих направлениях', () => {
  const port = { name: 'Порт', code: 'AA', country_code: 'RU' };
  const first = {
    id: 'first',
    type: 'sea',
    ...shipmentRoutePoints({ sea: { pol: { name: 'А' }, pod: port } }, '—'),
  };
  const second = (origin: typeof port) => ({
    id: 'second',
    type: 'sea',
    ...shipmentRoutePoints({ sea: { pol: origin, pod: { name: 'В' } } }, '—'),
  });
  expect(compactRouteLabel([first, second({ ...port })])).toBe('А → Порт → В');
  for (const other of [
    { ...port, code: 'BB' },
    { ...port, country_code: 'CN' },
    { ...port, code: 'BB', country_code: 'CN' },
  ]) {
    expect(compactRouteLabel([first, second(other)])).toBe('А → Порт · Порт → В');
    const reverse = {
      ...first,
      ...shipmentRoutePoints({ sea: { pol: { name: 'А' }, pod: other } }, '—'),
    };
    expect(compactRouteLabel([reverse, second(port)])).toBe('А → Порт · Порт → В');
  }
});

it('не склеивает одноимённые пункты с разными странами, адресами и идентификаторами', () => {
  const end = {
    destination_name: 'Порт',
    destination_country: 'RU',
    destination_address: 'Причал 1',
  };
  const start = { origin_name: 'Порт', origin_country: 'RU', origin_address: 'Причал 1' };
  const first = { ...sea, ...shipmentRoutePoints({ plan: { origin_name: 'А', ...end } }, '—') };
  const next = (plan: typeof start) => ({
    ...road,
    ...shipmentRoutePoints({ plan: { ...plan, destination_name: 'Б' } }, '—'),
  });
  expect(compactRouteLabel([first, next(start)])).toBe('А → Порт → Б');
  for (const change of [{ origin_country: 'CN' }, { origin_address: 'Причал 2' }]) {
    expect(compactRouteLabel([first, next({ ...start, ...change })])).toBe('А → Порт · Порт → Б');
  }
  const port = { name: 'Порт', id: 'one', country_code: 'RU' };
  const a = { ...sea, ...shipmentRoutePoints({ sea: { pol: { name: 'А' }, pod: port } }, '—') };
  const b = {
    ...road,
    ...shipmentRoutePoints(
      { air: { origin_airport: { ...port, id: 'two' }, destination_airport: { name: 'Б' } } },
      '—',
    ),
  };
  expect(compactRouteLabel([a, next({ ...start, origin_country: 'CN' })])).toBe(
    'А → Порт · Порт → Б',
  );
  expect(compactRouteLabel([a, next(start)])).toBe('А → Порт → Б');
  expect(compactRouteLabel([a, b])).toBe('А → Порт · Порт → Б');
});

it('не использует пробелы как точку стыка и не теряет начало после разрыва', () => {
  const a = {
    ...sea,
    ...shipmentRoutePoints({ plan: { origin_name: 'А', destination_name: '  ' } }, '—'),
  };
  const b = {
    ...road,
    ...shipmentRoutePoints({ plan: { origin_name: '  ', destination_name: 'Б' } }, '—'),
  };
  expect(compactRouteLabel([a, b])).toBe('А → — · — → Б');
  const c = {
    ...road,
    ...shipmentRoutePoints({ plan: { origin_name: 'Б', destination_name: 'В' } }, '—'),
  };
  expect(compactRouteLabel([a, b, c])).toBe('А → — · — → Б → В');
});

it.each(['sea', 'air'])(
  'объединяет один и тот же пункт %s вопреки адресам и странам плана',
  (type) => {
    const point = {
      id: 'port-1',
      name: 'Владивосток',
      code: type === 'sea' ? 'RUVVO' : 'VVO',
      country_code: 'RU',
      kind: type === 'sea' ? ('sea_port' as const) : ('airport' as const),
    };
    const first = {
      id: 'a',
      type,
      ...shipmentRoutePoints(
        {
          ...(type === 'sea' ? { sea: { pod: point } } : { air: { destination_airport: point } }),
          plan: {
            origin_name: 'Шанхай',
            destination_name: 'Склад А',
            destination_country: 'CN',
            destination_address: 'Склад 1',
          },
        },
        '—',
      ),
    };
    const second = {
      id: 'b',
      type,
      ...shipmentRoutePoints(
        {
          ...(type === 'sea'
            ? { sea: { pol: { ...point } } }
            : { air: { origin_airport: { ...point } } }),
          plan: {
            origin_name: 'Склад Б',
            origin_country: 'RU',
            origin_address: 'Склад 2',
            destination_name: 'Москва',
          },
        },
        '—',
      ),
    };
    expect(compactRouteLabel([first, second])).toBe('Шанхай → Владивосток → Москва');
  },
);

const createShipment = requestSchemas['/api/v1/shipments/create'];
const customer = '00000000-0000-4000-8000-000000000001';
const firstId = '00000000-0000-4000-8000-000000000002';
const secondId = '00000000-0000-4000-8000-000000000003';

it.each(['sea', 'air'] as const)(
  'проверяет смешанные стыки %s и плана в обоих направлениях по контракту BFF',
  (type) => {
    const point: TransportLocation = {
      id: '00000000-0000-4000-8000-000000000004',
      name: 'Владивосток',
      country_code: 'RU',
      kind: type === 'sea' ? 'sea_port' : 'airport',
      code: type === 'sea' ? 'RUVVO' : 'VVO',
    };
    for (const country of ['RU', 'CN']) {
      for (const planFirst of [true, false]) {
        const segments: LogisticsShipmentRouteSegment[] = [
          planFirst
            ? {
                id: firstId,
                type: 'road',
                plan: {
                  origin_name: 'Шанхай',
                  destination_name: point.name,
                  destination_country: country,
                },
              }
            : {
                id: firstId,
                type,
                plan: { origin_name: 'Шанхай' },
                ...(type === 'sea'
                  ? { sea: { pod: point } }
                  : { air: { destination_airport: point } }),
              },
          planFirst
            ? {
                id: secondId,
                type,
                plan: { destination_name: 'Москва' },
                ...(type === 'sea' ? { sea: { pol: point } } : { air: { origin_airport: point } }),
              }
            : {
                id: secondId,
                type: 'road',
                plan: {
                  origin_name: point.name,
                  origin_country: country,
                  destination_name: 'Москва',
                },
              },
        ];
        createShipment.parse({
          customer_id: customer,
          idempotency_key: 'mixed',
          route_segments: segments,
        });
        const route = segments.map((segment) => ({
          ...segment,
          ...shipmentRoutePoints(segment, '—'),
        }));
        expect(compactRouteLabel(route)).toBe(
          country === 'RU'
            ? 'Шанхай → Владивосток → Москва'
            : 'Шанхай → Владивосток · Владивосток → Москва',
        );
      }
    }
  },
);

it.each(['origin_country', 'destination_country'])(
  'контракт BFF требует код страны в поле %s',
  (field) => {
    const parse = (value: string) =>
      createShipment.safeParse({
        customer_id: customer,
        idempotency_key: 'country',
        route_segments: [{ id: firstId, type: 'road', plan: { [field]: value } }],
      });
    expect(parse('RU').success).toBe(true);
    const invalid = parse('Россия');
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues[0]?.path).toEqual(['route_segments', 0, 'plan', field]);
  },
);

it('при пустом названии порта использует имя и адрес из одного источника', () => {
  const port = { id: 'same', name: ' ' };
  const a = {
    ...sea,
    ...shipmentRoutePoints(
      {
        sea: { pod: port },
        plan: { origin_name: 'А', destination_name: 'Порт', destination_address: '1' },
      },
      '—',
    ),
  };
  const b = {
    ...road,
    ...shipmentRoutePoints(
      {
        sea: { pol: port },
        plan: { origin_name: 'Порт', origin_address: '2', destination_name: 'Б' },
      },
      '—',
    ),
  };
  expect(compactRouteLabel([a, b])).toBe('А → Порт · Порт → Б');
});

it('оставляет пустой маршрут без кнопки и раскрывает одиночный через ту же кнопку', () => {
  const empty = renderToStaticMarkup(<RegistryRoute compact />);
  expect(empty).toContain('registry-muted');
  expect(empty).not.toContain('<button');
  const single = renderToStaticMarkup(<RegistryRoute compact segments={[sea]} />);
  expect(single).toContain('aria-expanded="false"');
  expect(single).toContain(sea.direction);
});

it('сохраняет все пункты длинной цепочки в доступном тексте кнопки', () => {
  const segments = Array.from({ length: 30 }, (_, index) => ({
    id: String(index),
    type: 'road',
    from: String(index),
    to: String(index + 1),
    direction: `${index} → ${index + 1}`,
  }));
  const html = renderToStaticMarkup(<RegistryRoute compact segments={segments} />);
  expect(html).toContain(Array.from({ length: 31 }, (_, index) => index).join(' → '));
});

it('по умолчанию сохраняет первый участок, подробности и остальные участки в details', () => {
  const html = renderToStaticMarkup(
    <RegistryRoute segments={[{ ...sea, detail: 'Рейс 42' }, road]} />,
  );
  expect(html).toContain('class="registry-route"');
  expect(html).toContain('Рейс 42');
  expect(html).toContain('<details><summary>');
  expect(html.indexOf(sea.direction)).toBeLessThan(html.indexOf('<details>'));
  expect(html.indexOf(road.direction)).toBeGreaterThan(html.indexOf('<details>'));
  expect(html).not.toContain('shipment-route-toggle');
});

it('передаёт таблице сохранённые ширины, порядок, сортировку и ссылку на поставку', () => {
  const definitions = shipmentRegistryColumns('Нет пункта', '—');
  expect(definitions.map((column) => column.width)).toEqual([130, 182, 208, 403, 195, 182]);
  const columns = restoreColumns(
    [
      { id: 'status', visible: true, width: 237 },
      { id: 'number', visible: true, width: 174 },
      { id: 'route', visible: true, width: 415 },
    ],
    definitions,
  );
  const item = { id: '4821', number: 'П-4821', status: 'В пути' } as Shipment;
  const html = renderToStaticMarkup(
    <RegistryTable
      items={[item]}
      definitions={definitions}
      columns={{
        columns,
        definitions,
        setColumns: () => {},
        newColumns: [],
        acknowledgeColumns: () => {},
        guidanceKey: '',
      }}
      sort="number"
      descending={true}
      onSort={() => {}}
      onOpen={() => {}}
    />,
  );
  expect(html).toContain('aria-valuenow="237"');
  expect(html).toContain('aria-valuenow="174"');
  expect(html).toContain('aria-valuenow="415"');
  expect(html).toContain('aria-sort="descending"');
  expect(html).toContain('href="#/shipments/4821"');
  expect(html).toContain('П-4821</a>');
  expect(html).toContain('data-tone="transit"');
  expect(html.indexOf('data-tone="transit"')).toBeLessThan(html.indexOf('П-4821</a>'));
});

// Контейнер для клиентского рендера React в окружении без браузера.
class TestElement extends EventTarget {
  nodeType = 1;
  ownerDocument = testDocument;
  parentNode: TestElement | null = null;
  children: TestElement[] = [];
  attributes = new Map<string, string>();
  style = {};
  tagName: string;
  private text = '';

  constructor(tag: string) {
    super();
    this.tagName = tag.toUpperCase();
  }

  get nodeName() {
    return this.tagName;
  }

  get textContent(): string {
    return this.text + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value: string) {
    this.text = value;
    this.children = [];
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
    return child;
  }

  removeChild(child: TestElement) {
    this.children = this.children.filter((entry) => entry !== child);
    child.parentNode = null;
    return child;
  }

  findAll(tag: string): TestElement[] {
    return [
      ...(this.tagName === tag ? [this] : []),
      ...this.children.flatMap((child) => child.findAll(tag)),
    ];
  }
}

const testDocument = Object.assign(new EventTarget(), {
  createElement(tag: string): TestElement {
    return new TestElement(tag);
  },
  createElementNS(_namespace: string, tag: string): TestElement {
    return new TestElement(tag);
  },
  createTextNode(text: string): TestElement {
    const child = new TestElement('#text');
    child.nodeType = 3;
    child.textContent = text;
    return child;
  },
});

it('клик раскрывает и сворачивает только выбранную строку без открытия карточки', async () => {
  vi.stubGlobal('document', testDocument);
  vi.stubGlobal('window', { document: testDocument, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = new TestElement('div');
  const openCard = vi.fn();
  const root = createRoot(container as unknown as HTMLElement);
  async function click(target: TestElement) {
    const event = new Event('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    await act(async () => {
      container.dispatchEvent(event);
    });
  }
  try {
    await act(async () => {
      root.render(
        <table>
          <tbody>
            {['4821', '4822'].map((id) => (
              <tr key={id} onClick={() => openCard(id)}>
                <td>{id}</td>
                <td>
                  <RegistryRoute compact segments={[sea, road]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>,
      );
    });
    const rows = container.findAll('TR');
    const buttons = container.findAll('BUTTON');
    const expanded = () => buttons.map((button) => button.attributes.get('aria-expanded'));
    expect(expanded()).toEqual(['false', 'false']);
    await click(buttons[0]);
    expect(expanded()).toEqual(['true', 'false']);
    expect(rows[0].findAll('SMALL').map((part) => part.textContent)).toEqual([
      sea.direction,
      road.direction,
    ]);
    expect(rows[0].findAll('LI')).toHaveLength(2);
    expect(rows[1].findAll('LI')).toHaveLength(0);
    expect(openCard).not.toHaveBeenCalled();
    await click(buttons[0]);
    expect(expanded()).toEqual(['false', 'false']);
    expect(container.findAll('LI')).toHaveLength(0);
    await click(buttons[1]);
    expect(expanded()).toEqual(['false', 'true']);
    expect(rows[0].findAll('LI')).toHaveLength(0);
    expect(rows[1].findAll('LI')).toHaveLength(2);
    expect(openCard).not.toHaveBeenCalled();
    await click(rows[0].findAll('TD')[0]);
    expect(openCard).toHaveBeenCalledExactlyOnceWith('4821');
  } finally {
    try {
      await act(async () => {
        root.unmount();
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    } finally {
      vi.unstubAllGlobals();
    }
  }
});

it.each([
  ['Задержка', 'warning'],
  ['В пути', 'transit'],
  ['Доставлено', 'success'],
  ['In transit', 'transit'],
  ['Ожидает уточнения', 'neutral'],
])('отображает статус «%s» дословно с тоном %s', (status, tone) => {
  const html = renderToStaticMarkup(<ShipmentStatus status={status} />);
  expect(html).toContain(`data-tone="${tone}"`);
  expect(html).toContain(`<span>${status}</span>`);
});
