import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RouteEditorFields } from './RouteEditor';

type EditorProps = ComponentProps<typeof RouteEditorFields>;
type Customer = EditorProps['customers'][number];

vi.mock('../counterparties/CustomerSelect', () => ({ CustomerSelect: () => null }));
vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({ locale: 'ru', translate: (key: string) => key }),
}));
vi.mock('./RoadFields', () => ({ RoadFields: () => null }));
vi.mock('./TransportationRouteHeading', () => ({ TransportationRouteHeading: () => null }));

vi.mock('./RouteStageTitle', () => ({ RouteStageTitle: () => null }));
vi.mock('./RailFields', () => ({ RailFields: () => null }));

// Минимальный DOM для ReactDOM в Node. Хуки, эффекты и размонтирование настоящие.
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
};

function mountEditor(segments: EditorProps['segments']) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', { document: documentStub, HTMLIFrameElement: class {} });
  const container = new ElementStub('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  function labels(node: ElementStub): string[] {
    return node.attributes.get('class') === 'route-summary-carrier'
      ? [node.textContent]
      : node.children.flatMap(labels);
  }
  return {
    render(customers: EditorProps['customers']) {
      act(() =>
        root.render(
          <RouteEditorFields
            initial={{ shipment_id: 'shipment', route_segments: [] }}
            session={{} as EditorProps['session']}
            customers={customers}
            segments={segments}
            onChange={vi.fn()}
          />,
        ),
      );
      return labels(container);
    },
    close: () => {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    },
  };
}

it('читает справочник один раз при отсутствии перевозчиков всех участков', ({ onTestFinished }) => {
  let idReads = 0;
  const customerCount = 80;
  const stageCount = 60;
  const customers = Array.from(
    { length: customerCount },
    (_, index) =>
      ({
        get id() {
          idReads += 1;
          return `customer-${index}`;
        },
        name: `Перевозчик ${index}`,
      }) as Customer,
  );
  const segments: EditorProps['segments'] = Array.from({ length: stageCount }, (_, index) => ({
    id: `stage-${index}`,
    mode: 'road',
    contractor_id: `missing-${index}`,
  }));

  const editor = mountEditor(segments);
  onTestFinished(editor.close);
  const labels = editor.render(customers);

  expect(idReads).toBe(customerCount);
  expect(labels).toEqual(Array(stageCount).fill('forms.carrierNotSelected'));
});

it('сохраняет порядок и первое совпадение при замене справочника в открытом редакторе', ({
  onTestFinished,
}) => {
  const segments: EditorProps['segments'] = [
    { id: 'stage-z', mode: 'road', contractor_id: 'named' },
    { id: 'stage-a', mode: 'rail', contractor_id: 'empty' },
    { id: 'stage-m', mode: 'road', contractor_id: 'missing' },
    { id: 'stage-c', mode: 'pickup', contractor_id: 'another' },
    { id: 'stage-b', mode: 'road' },
  ];
  const customers = [
    { id: 'another', name: 'Другой перевозчик' } as Customer,
    { id: 'empty', name: '' } as Customer,
    { id: 'empty', name: 'Второе имя' } as Customer,
    { id: 'named', name: 'Первый перевозчик' } as Customer,
    { id: 'named', name: 'Второй перевозчик' } as Customer,
  ];
  const replacement = [
    { id: 'missing', name: 'Добавленный перевозчик' } as Customer,
    { id: 'named', name: 'Новое имя' } as Customer,
  ];

  const editor = mountEditor(segments);
  onTestFinished(editor.close);
  expect(editor.render(customers)).toEqual([
    'Первый перевозчик',
    'forms.carrierNotSelected',
    'forms.carrierNotSelected',
    'Другой перевозчик',
    'forms.carrierNotSelected',
  ]);
  expect(editor.render(replacement)).toEqual([
    'Новое имя',
    'forms.carrierNotSelected',
    'Добавленный перевозчик',
    'forms.carrierNotSelected',
    'forms.carrierNotSelected',
  ]);
});
