import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import '../../shared/theme/tokens.css';
import '../src/app/style.css';
import '../src/app/workspaceDesign.css';
import './recordForms.css';

const pages = {
  label: 'Финансовая метка',
  payment: 'Платёж',
  bank: 'Банковский счёт',
};
const query = new URLSearchParams(location.search);
export const long = query.has('long');

type Props = { page: keyof typeof pages; children: ReactNode };

export function Comparison({ page, children }: Props) {
  const wide = query.has('wide') || query.get('width') === '601';
  const [width, setWidth] = useState(wide ? 601 : 600);
  const host = useRef<HTMLElement>(null);
  const [result, setResult] = useState('');
  useLayoutEffect(() => {
    const article = host.current!;
    const measure = () => {
      const card = article.querySelector<HTMLElement>('.record-workbench');
      if (!card || !card.offsetWidth) return setResult('');
      const style = getComputedStyle(card);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const inner = card.clientWidth - padding;
      const grid = card.querySelector<HTMLElement>('.record-grid');
      const tracks = grid?.offsetWidth ? getComputedStyle(grid).gridTemplateColumns : '';
      const columns = tracks ? tracks.split(' ').length : 0;
      const fits = card.scrollWidth <= card.clientWidth;
      const ok = inner === width && fits && (!columns || columns === (width === 600 ? 1 : 2));
      setResult(
        `Внутри ${inner} px · Карточка ${card.offsetWidth} px` +
          (columns ? ` · Колонок ${columns}` : '') +
          (ok ? ' · ✓' : fits ? ' · Проверьте сетку' : ' · Переполнение'),
      );
    };
    const resize = new ResizeObserver(measure);
    resize.observe(article);
    const changes = new MutationObserver(measure);
    changes.observe(article, { childList: true, subtree: true, attributes: true });
    measure();
    return () => {
      resize.disconnect();
      changes.disconnect();
    };
  }, [width]);

  const options = new URLSearchParams(query);
  options.set('width', String(width));
  options.delete('wide');
  if (long) options.delete('long');
  else options.set('long', '1');
  const href = '?' + options + location.hash;
  return (
    <>
      <h1>Сравнение форм</h1>
      <nav aria-label="Примеры">
        {Object.entries(pages).map(([key, title]) => (
          <a
            key={key}
            aria-current={page === key ? 'page' : undefined}
            href={`./${key}Example.html?width=${width}${long ? '&long' : ''}`}
          >
            {title}
          </a>
        ))}
      </nav>
      <p>
        Сравните отступы шапки и полей. При 600 px внутри карточки видна одна колонка, при 601 px —
        две. Внешняя ширина включает отступы и рамку.
      </p>
      {page === 'bank' && <p>Раскройте строку счёта для просмотра реквизитов.</p>}
      <p>
        Измените запись, очистите обязательное поле и сохраните. Проверьте ошибку и отмену. Затем
        исправьте поле и сохраните дважды. Первый запрос вернёт ошибку, повтор сохранит данные до
        перезагрузки. Запросы остаются в браузере.
      </p>
      <div className="example-options">
        {[600, 601].map((size) => (
          <button key={size} aria-pressed={width === size} onClick={() => setWidth(size)}>
            {size} px
          </button>
        ))}
        <a href={href}>{long ? 'Обычные значения' : 'Длинные значения'}</a>
        <span>
          Отправок <output id="requests">0</output>
        </span>
      </div>
      <p aria-live="polite">{result}</p>
      <article ref={host} className={width === 600 ? 'narrow' : 'wide'}>
        {children}
      </article>
    </>
  );
}
