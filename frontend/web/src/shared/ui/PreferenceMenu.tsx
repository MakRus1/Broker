import { useEffect, useRef, useState, type ReactNode } from 'react';
import '../../../../shared/theme/controls.css';

export function PreferenceMenu<T extends string>({
  title,
  icon,
  value,
  options,
  onChange,
}: {
  title: string;
  icon: ReactNode;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <div
      className="theme-control"
      ref={ref}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="theme-trigger"
        ref={trigger}
        aria-label={title}
        title={title}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {icon}
      </button>
      {open && (
        <div className="theme-menu" role="group" aria-label={title}>
          <span className="theme-menu-title">{title}</span>

          {options.map((item) => (
            <button
              type="button"
              key={item.value}
              aria-pressed={value === item.value}
              onClick={() => onChange(item.value)}
            >
              {item.label}
              <span aria-hidden="true">{value === item.value ? '✓' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
