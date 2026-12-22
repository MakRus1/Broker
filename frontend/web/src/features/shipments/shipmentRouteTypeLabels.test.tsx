import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import type { Session } from '../../shared/api/session';
import { ShipmentRoute } from './ShipmentRoute';

let locale: 'en' | 'ru' = 'en';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    locale,
    translate: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
      translate(locale, key, values),
  }),
}));

vi.mock('../routes/RoutePlan', () => ({
  RoutePlanFields: () => null,
  RoutePlanView: () => null,
}));

type RouteType = { code: string; name: string };

function routeElement(types: RouteType[], segmentTypes: string[], allowedTypes: string[]) {
  return (
    <ShipmentRoute
      segments={segmentTypes.map((type, index) => ({ id: `stage-${index}`, type }))}
      allowedTypes={allowedTypes}
      types={types}
      session={{} as Session}
      customers={[]}
      onChange={vi.fn()}
    />
  );
}

it('bounds dictionary code reads across stage headings and all select options', () => {
  let codeReads = 0;
  const codes = Array.from({ length: 64 }, (_, index) => `custom-${index}`);
  const types = codes.map((code) => ({
    get code() {
      codeReads += 1;
      return code;
    },
    name: `Label for ${code}`,
  }));
  const segmentTypes = Array.from({ length: 12 }, () => 'custom-63');
  const allowedTypes = [...codes.slice(-8), 'unknown-mode'];
  const html = renderToStaticMarkup(routeElement(types, segmentTypes, allowedTypes));
  const labelRequests = segmentTypes.length * (1 + allowedTypes.length);

  expect(html).toContain('<span title="Label for custom-63">Label for custom-63</span>');
  expect(codeReads).toBeLessThanOrEqual(types.length + labelRequests);
});

type TestClick = {
  type: 'click';
  button: number;
  target: RouteElement;
};

// Минимальный DOM для клиентского рендеринга React и портала Select в Vitest.
class RouteElement {
  readonly nodeType: number;
  readonly ownerDocument = routeDocument;
  readonly children: RouteElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly style = {};
  private readonly clickListeners: ((event: TestClick) => void)[] = [];

  constructor(
    readonly tagName: string,
    public nodeValue = '',
  ) {
    this.nodeType = tagName === '#text' ? 3 : 1;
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

  appendChild(child: RouteElement) {
    this.children.push(child);
    return child;
  }

  removeChild(child: RouteElement) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error('Удаляемый элемент отсутствует');
    this.children.splice(index, 1);
    return child;
  }

  addEventListener(type: string, listener: (event: TestClick) => void, capture?: boolean) {
    if (type === 'click' && !capture) this.clickListeners.push(listener);
  }

  click(target: RouteElement) {
    for (const listener of this.clickListeners) listener({ type: 'click', button: 0, target });
  }

  closest() {
    return null;
  }

  getBoundingClientRect() {
    return { top: 24, bottom: 56, left: 16, width: 180 };
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }

  findAll(match: (element: RouteElement) => boolean): RouteElement[] {
    return this.children.flatMap((child) => [
      ...(match(child) ? [child] : []),
      ...child.findAll(match),
    ]);
  }
}

const routeDocument = {
  nodeType: 9,
  addEventListener() {},
  removeEventListener() {},
  createElement(tag: string): RouteElement {
    return new RouteElement(tag.toUpperCase());
  },
  createElementNS(_namespace: string, tag: string): RouteElement {
    return new RouteElement(tag);
  },
  createTextNode(text: string): RouteElement {
    return new RouteElement('#text', text);
  },
};

it('обновляет заголовки и открытый список вариантов в смонтированном маршруте', async () => {
  const types = [
    { code: 'road', name: 'Dictionary road label' },
    { code: 'custom-mode', name: 'First dictionary label' },
    { code: 'custom-mode', name: 'Second dictionary label' },
  ];
  const segmentTypes = ['road', 'custom-mode', 'unknown-mode'];
  const allowedTypes = ['road', 'custom-mode'];

  const container = routeDocument.createElement('div');
  const body = routeDocument.createElement('body');
  const document = { ...routeDocument, body };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', {
    document,
    HTMLIFrameElement: class {},
    innerHeight: 768,
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

  try {
    const root = createRoot(container as unknown as HTMLElement);
    async function render(dictionary: RouteType[]) {
      await act(async () => root.render(routeElement(dictionary, segmentTypes, allowedTypes)));
    }

    function expectLabels(roadLabel: string, dictionaryLabel: string) {
      const headings = container.findAll((element) => element.tagName === 'SUMMARY');
      const labels = [roadLabel, dictionaryLabel, 'unknown-mode'];
      expect(headings).toHaveLength(labels.length);
      labels.forEach((label, index) => expect(headings[index].textContent).toContain(label));
      const lists = body.findAll((element) => element.attributes.get('role') === 'listbox');
      expect(lists).toHaveLength(1);
      const options = lists[0].findAll((element) => element.attributes.get('role') === 'option');
      expect(options.map((option) => option.textContent)).toEqual(labels);
    }

    try {
      const englishRoad = translate('en', 'registryValue.mode.road');
      const russianRoad = translate('ru', 'registryValue.mode.road');
      expect(englishRoad).not.toBe(russianRoad);
      await render(types);
      const triggers = () =>
        container.findAll((element) => element.attributes.get('role') === 'combobox');
      expect(triggers()).toHaveLength(3);
      const trigger = triggers()[2];
      await act(async () => container.click(trigger));
      expectLabels(englishRoad, 'First dictionary label');

      locale = 'ru';
      await render(types);
      expect(triggers()[2]).toBe(trigger);
      expectLabels(russianRoad, 'First dictionary label');

      await render([{ code: 'custom-mode', name: 'Updated dictionary label' }, ...types]);
      expect(triggers()[2]).toBe(trigger);
      expectLabels(russianRoad, 'Updated dictionary label');
    } finally {
      await act(async () => root.unmount());
    }
  } finally {
    locale = 'en';
    vi.unstubAllGlobals();
  }
});
