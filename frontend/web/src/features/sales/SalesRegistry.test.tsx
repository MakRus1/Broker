import type { SalesCard, SalesSettings } from '../../shared/api/bff';
import type { Session } from '../../shared/api/session';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { RegistryColumn } from '../registry/RegistryTable';
import { SalesRegistry } from './SalesRegistry';

const cards: SalesCard[] = Array.from({ length: 41 }, (_, index) => ({
  id: `card-${index}`,
  organization_id: 'organization',
  customer_id: 'customer',
  manager_subject: 'manager',
  revision: 0,
  stage_id: index === 40 ? 'unknown' : 'stage-999',
}));

vi.mock('../registry/useRegistry', () => ({
  useRegistry: () => ({ query: {} }),
  RegistryView: ({ columns }: { columns: RegistryColumn<SalesCard>[] }) => {
    const stage = columns.find((column) => column.id === 'stage');
    return (
      <table>
        <tbody>
          {cards.map((card) => (
            <tr key={card.id}>
              <td>{stage?.render(card)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  },
}));

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));

function registryElement(settings: SalesSettings) {
  const session: Pick<Session, 'permissions'> = { permissions: [] };
  return <SalesRegistry resource="cards" session={session as Session} active settings={settings} />;
}

it('читает идентификаторы длинного справочника не чаще одного раза на запись', () => {
  let idReads = 0;
  const stages = Array.from({ length: 1000 }, (_, index) => ({
    get id() {
      idReads += 1;
      return `stage-${index}`;
    },
    name: `Стадия ${index}`,
  })) as SalesSettings['stages'];

  const html = renderToStaticMarkup(registryElement({ revision: 1, stages }));
  expect(html.match(/<td>Стадия 999<\/td>/g)).toHaveLength(40);
  expect(html).toContain('<td>—</td>');
  expect(idReads).toBeLessThanOrEqual(stages.length);
});

// Минимальные DOM-узлы для проверки обновления смонтированного реестра через React DOM.
class RegistryElement {
  readonly nodeType = 1;
  readonly ownerDocument = registryDocument;
  readonly children: RegistryElement[] = [];
  textContent = '';

  constructor(public tagName: string) {}

  addEventListener() {}
  removeEventListener() {}

  appendChild(child: RegistryElement) {
    this.children.push(child);
  }

  removeChild(child: RegistryElement) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error('Удаляемый узел отсутствует');
    this.children.splice(index, 1);
  }
}

const registryDocument = {
  nodeType: 9,
  addEventListener() {},
  createElement: (tag: string): RegistryElement => new RegistryElement(tag),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it('показывает первое совпадение и обновляет подписи в смонтированном реестре', () => {
  const stages = [
    { id: 'stage-999', name: 'Переговоры' },
    { id: 'stage-999', name: 'Дубликат' },
  ] as SalesSettings['stages'];
  const initial = { revision: 1, stages };
  const updated = {
    revision: 2,
    stages: [{ ...stages[0], name: 'Согласование' }, stages[1]],
  };

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', registryDocument);
  vi.stubGlobal('window', { document: registryDocument, HTMLIFrameElement: class {} });
  const container = new RegistryElement('DIV');
  const root = createRoot(container as unknown as HTMLElement);
  const stageLabels = () => {
    const rows = container.children[0].children[0].children;
    return rows.map((row) => row.children[0].textContent);
  };

  try {
    act(() => root.render(registryElement(initial)));
    expect(stageLabels()).toEqual([...Array(40).fill('Переговоры'), '—']);

    act(() => root.render(registryElement(updated)));
    expect(stageLabels()).toEqual([...Array(40).fill('Согласование'), '—']);
  } finally {
    act(() => root.unmount());
  }
});
