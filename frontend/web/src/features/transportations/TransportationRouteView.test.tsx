import { act, useEffect, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { api } from '../../shared/api/bff';
import { RouteView, TransportationPage } from './TransportationPage';

type RouteProps = ComponentProps<typeof RouteView>;
type Customer = RouteProps['customers'][number];
type PageProps = ComponentProps<typeof TransportationPage>;

vi.mock('../../shared/api/bff', () => ({ api: vi.fn() }));
vi.mock('../../shared/api/useActivationLoad', () => ({
  useActivationLoad(active: boolean, load: (signal: AbortSignal) => Promise<void>) {
    useEffect(() => {
      if (!active) return;
      const controller = new AbortController();
      void load(controller.signal);
      return () => controller.abort();
    }, [active, load]);
  },
}));
vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({ locale: 'ru', translate: (key: string) => key }),
}));
vi.mock('../../shared/ui/VisitedPanel', () => ({
  VisitedPanel: ({ active, children }: { active: boolean; children: ReactNode }) =>
    active ? children : null,
}));
vi.mock('../../shared/ui/record/RecordPage', () => ({
  RecordPage: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../shared/ui/record/RecordLayout', () => ({
  RecordHeading: () => null,
  RecordSection: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
vi.mock('../routes/RouteStageTitle', () => ({ RouteStageTitle: () => null }));
vi.mock('../routes/RailFields', () => ({ RailDetailsView: () => null }));
vi.mock('../routes/TransportationRouteHeading', () => ({ TransportationRouteHeading: () => null }));

function carrierLabels(route: RouteProps['route_segments'], customers: RouteProps['customers']) {
  const html = renderToStaticMarkup(<RouteView route_segments={route} customers={customers} />);
  return Array.from(html.matchAll(/class="route-summary-carrier">([^<]*)</g), (match) => match[1]);
}

it('читает ID каждого контрагента один раз для длинного маршрута без совпадений', () => {
  let idReads = 0;
  const count = 80;
  const customers = Array.from(
    { length: count },
    (_, index) =>
      ({
        get id() {
          idReads += 1;
          return `customer-${index}`;
        },
        name: `Перевозчик ${index}`,
      }) as Customer,
  );
  const route: RouteProps['route_segments'] = Array.from({ length: count }, (_, index) => ({
    id: `stage-${index}`,
    mode: 'rail',
    contractor_id: `unknown-${index}`,
  }));

  const labels = carrierLabels(route, customers);

  expect(labels).toHaveLength(count);
  expect(new Set(labels)).toEqual(new Set(carrierLabels(route.slice(0, 1), [])));
  expect(idReads).toBe(count);
});

// Минимальные DOM-операции для монтирования и обновления через React DOM.
class ElementStub {
  readonly ownerDocument = documentStub;
  readonly children: ElementStub[] = [];
  readonly attributes = new Map<string, string>();
  textContent = '';

  constructor(
    readonly tagName: string,
    readonly nodeType = 1,
  ) {}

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
  insertBefore(child: ElementStub, reference: ElementStub) {
    this.children.splice(this.children.indexOf(reference), 0, child);
  }
  removeChild(child: ElementStub) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error('Удаляемый элемент отсутствует');
    this.children.splice(index, 1);
  }
  descendants(): ElementStub[] {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }
}

const documentStub = {
  nodeType: 9,
  addEventListener() {},
  createElement: (tag: string): ElementStub => new ElementStub(tag),
  createTextNode: (value: string) =>
    Object.assign(new ElementStub('#text', 3), { nodeValue: value }),
};

it('обновляет подписи на смонтированной странице при получении справочника', async () => {
  const route: RouteProps['route_segments'] = [
    { id: 'stage-b', mode: 'rail', contractor_id: 'carrier-b' },
    { id: 'stage-empty', mode: 'rail', contractor_id: 'carrier-empty' },
    { id: 'stage-a', mode: 'rail', contractor_id: 'carrier-a' },
    { id: 'stage-unknown', mode: 'rail', contractor_id: 'carrier-unknown' },
  ];
  const customers = [
    { id: 'carrier-a', name: 'Перевозчик А' },
    { id: 'carrier-b', name: 'Перевозчик Б' },
    { id: 'carrier-a', name: 'Дубликат А' },
    { id: 'carrier-empty', name: '' },
    { id: 'carrier-empty', name: 'Дубликат пустого имени' },
  ] as Customer[];
  const linkedCustomer = { id: 'shipment-customer', name: 'Связанный заказчик' };
  const duplicateCustomers = [
    { id: linkedCustomer.id, name: 'Первый заказчик' },
    { id: linkedCustomer.id, name: 'Дубликат заказчика' },
  ] as Customer[];
  const session = {
    permissions: ['shipments.read', 'counterparties.read'],
  } as PageProps['session'];
  const onError = vi.fn();
  const apiMock = vi.mocked(api as (...args: Parameters<typeof api>) => Promise<unknown>);
  apiMock.mockImplementation(async (path, _session, request) => {
    if (path === '/api/v1/transportations/get') {
      return {
        transportation: {
          id: 'transportation',
          shipment_id: 'shipment',
          type: 'air',
          revision: 1,
          route_segments: route,
        },
      };
    }
    if (path === '/api/v1/shipments/get') {
      return { shipment: { customer_id: linkedCustomer.id } };
    }
    if (
      path === '/api/v1/counterparties/get' &&
      (request as { id?: string } | undefined)?.id === linkedCustomer.id
    ) {
      return { counterparty: linkedCustomer };
    }
    throw new Error('Запись отсутствует в справочнике');
  });

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', { document: documentStub, HTMLIFrameElement: class {} });
  const container = new ElementStub('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  const render = (directory: Customer[]) =>
    root.render(
      <TransportationPage
        id="transportation"
        session={session}
        editing={false}
        customers={directory}
        onError={onError}
      />,
    );
  const carriers = () =>
    container
      .descendants()
      .filter((element) => element.attributes.get('class') === 'route-summary-carrier');
  const customerLabel = () =>
    container
      .descendants()
      .find(({ children: [label] }) => label?.textContent === 'registryValue.roles.customer')
      ?.children[1]?.textContent;
  const fallback = 'forms.carrierNotSelected';

  try {
    await act(async () => render([]));
    const initialCarriers = carriers();
    expect(initialCarriers.map((element) => element.textContent)).toEqual(Array(4).fill(fallback));
    expect(customerLabel()).toBe('Связанный заказчик');

    await act(async () => render([...customers, ...duplicateCustomers]));
    expect(carriers()[0]).toBe(initialCarriers[0]);
    expect(carriers().map((element) => element.textContent)).toEqual([
      'Перевозчик Б',
      fallback,
      'Перевозчик А',
      fallback,
    ]);
    expect(customerLabel()).toBe('Первый заказчик');

    await act(async () => render([...customers, { ...duplicateCustomers[0], name: '' }]));
    expect(customerLabel()).toBe('—');

    const unnamedCustomer = { id: linkedCustomer.id } as Customer;
    await act(async () => render([...customers, unnamedCustomer]));
    expect(customerLabel()).toBe('—');
    expect(onError).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    apiMock.mockReset();
  }
});
