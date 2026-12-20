import { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../shared/theme/tokens.css';
import '../src/app/style.css';
import '../src/app/workspaceDesign.css';
import { examples, RecordExample } from '../src/shared/ui/record/RecordForm.examples';

function Measurement({ width }: { width: number }) {
  const output = useRef<HTMLOutputElement>(null);
  const [result, setResult] = useState('');
  useLayoutEffect(() => {
    const section = output.current!.parentElement!;
    const page = section.querySelector<HTMLElement>('.record-workbench')!;
    const grid = section.querySelector<HTMLElement>('.record-grid')!;
    const measure = () => {
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const fits = page.scrollWidth <= page.clientWidth;
      const ok = page.clientWidth === width && columns === (width === 600 ? 1 : 2) && fits;
      setResult(`${ok ? '✓' : 'Ошибка'} · ${page.clientWidth} px · колонок ${columns}`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [width]);
  return <output ref={output}>{result}</output>;
}

createRoot(document.querySelector('main')!).render(
  <>
    {([600, 601] as const).map((width) => (
      <div key={width}>
        <h2>{width} px</h2>
        {examples.map((kind) =>
          (['view', 'edit', 'create', 'readonly'] as const).map((initial) => (
            <section key={kind + initial}>
              <p>
                {kind} · {initial}
              </p>
              <Measurement width={width} />
              <RecordExample kind={kind} initial={initial} width={width} />
            </section>
          )),
        )}
      </div>
    ))}
  </>,
);
