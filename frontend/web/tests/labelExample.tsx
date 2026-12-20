import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../shared/theme/tokens.css';
import '../src/app/style.css';
import '../src/app/workspaceDesign.css';
import { workspaceId } from '../src/app/workspace';
import { FinancialLabelsPage } from '../src/features/finance/labels/FinancialLabelsPage';
import type { FinancialLabel } from '../src/shared/api/bff';
import type { Session } from '../src/shared/api/session';

const query = new URLSearchParams(location.search);
const session: Session = {
  actor: 'label-example',
  subject: 'label-example',
  organization_id: 'example',
  display_name: 'Тест',
  csrf_token: '',
  permissions: ['finance.read_financial_labels', 'finance.write_financial_labels'],
};
if (query.has('readonly')) session.permissions.pop();
if (query.has('denied')) session.permissions = [];

let label: FinancialLabel = {
  id: 'a1bbcab2-47a3-4ba2-8328-532a576a3080',
  name: 'Перевозка'.repeat(16),
  direction: 'both',
  currency: 'RUB',
  unit: 'day',
  vat_mode: 'rate',
  vat_rate_basis_points: 1750,
  archived: true,
  note: 'ДлинноеПримечание'.repeat(24),
  revision: query.has('stale') ? 2 : 1,
};
const view = () => `/financial-labels/${label.id}`;
const routeFromHash = () => location.hash.slice(1) || view();

// Только эта страница Vite. Запросы к серверу не отправляются.
let attempts = 0;
window.fetch = async (path, init) => {
  if (path === '/api/v1/financial-labels/get') return Response.json({ label });
  if (path !== '/api/v1/financial-labels/save') throw new Error(String(path));
  const { expected_revision, ...fields } = JSON.parse(String(init?.body));
  const attempt = ++attempts;
  document.querySelector('#requests')!.textContent = String(attempt);
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (attempt === 1)
    return Response.json({ message: 'Тестовая ошибка. Повторите сохранение.' }, { status: 500 });
  label = { ...fields, revision: expected_revision + 1 };
  return Response.json({ label });
};

function Example() {
  const [route, setRoute] = useState(routeFromHash);
  const [width, setWidth] = useState(query.has('wide') ? 601 : 600);
  const [measurement, setMeasurement] = useState('');
  useEffect(() => {
    const changed = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    const article = document.querySelector('article')!;
    const observer = new ResizeObserver(() => {
      const page = article.querySelector<HTMLElement>('.record-workbench');
      const grid = article.querySelector<HTMLElement>('.record-grid');
      if (!page || !grid) return setMeasurement('');
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const fits = page.scrollWidth <= page.clientWidth;
      const ok = page.clientWidth === width && columns === (width === 600 ? 1 : 2) && fits;
      setMeasurement(`${ok ? '✓' : 'Ошибка'} · ${page.clientWidth} px · колонок ${columns}`);
    });
    observer.observe(article);
    return () => observer.disconnect();
  }, [width, route]);
  return (
    <>
      <nav>
        <button onClick={() => setWidth(600)}>600 px</button>
        <button onClick={() => setWidth(601)}>601 px</button>
        <a href={'#' + view()}>Просмотр</a>
        <a href={'#' + view() + '/edit'}>Правка</a>
        <a href="#/financial-labels/new">Создание</a>
        <a href="?readonly">Только чтение</a>
        <a href="?denied">Без доступа</a>
        <a href="?">С записью</a>
      </nav>
      <p>
        {measurement} · Запросов сохранения <output id="requests">0</output>
      </p>
      <article style={{ width }}>
        <FinancialLabelsPage
          key={workspaceId(route)}
          route={route}
          active
          session={session}
          onError={() => {}}
          onTitle={() => {}}
          onSaved={(saved) => {
            const next = '/financial-labels/' + saved.id;
            setRoute(next);
            location.hash = next;
          }}
          onCancel={() => (location.hash = view())}
        />
      </article>
    </>
  );
}

createRoot(document.querySelector('main')!).render(<Example />);
