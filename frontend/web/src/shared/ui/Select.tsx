import { useLocalization } from '../../features/localization/Localization';
import { useEffect, useLayoutEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

export function Chevron() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function selectKeyAction(key: string, open: boolean, index: number, count: number) {
  if (key === 'Escape') return open ? 'close' : undefined;
  if (key === 'Enter') return open ? 'choose' : undefined;
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
  if (!open) return 'open';
  return count ? (index + (key === 'ArrowDown' ? 1 : -1) + count) % count : -1;
}

export function Select({
  label,
  value,
  options,
  onChange,
  disabled = false,
  searchable = false,
  selectedLabel,
  validation,
  hideLabel = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  searchable?: boolean;
  selectedLabel?: string;
  validation?: { name: string; error?: string; clear: () => void };
  hideLabel?: boolean;
}) {
  const { translate } = useLocalization();
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const activeOption = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const choices = options.filter(
    (item) =>
      !searchable ||
      `${item.value} ${item.label}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const selectedOption = options.find((item) => item.value === value);
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    width: 0,
    maxHeight: 240,
    transform: '',
  });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!open) return;
    if (searchable) search.current?.focus();
    const update = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upwards = below < 180 && above > below;
      const height = Math.min(240, upwards ? above : below);
      setPosition({
        left: rect.left,
        width: rect.width,
        top: upwards ? rect.top - 8 : rect.bottom + 8,
        transform: upwards ? 'translateY(-100%)' : '',
        maxHeight: height,
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, searchable]);
  const index = choices.length ? Math.max(0, Math.min(active, choices.length - 1)) : -1;
  const activeId = open && index >= 0 ? `${id}-${index}` : undefined;
  useLayoutEffect(() => {
    const list = popup.current;
    const option = activeOption.current;
    if (!list || !option) return;
    const bounds = list.getBoundingClientRect();
    const top = search.current?.getBoundingClientRect().bottom ?? bounds.top + list.clientTop;
    const bottom = bounds.top + list.clientTop + list.clientHeight;
    const rect = option.getBoundingClientRect();
    if (rect.top < top) list.scrollTop += rect.top - top;
    else if (rect.bottom > bottom) list.scrollTop += rect.bottom - bottom;
  }, [activeId, query, position.width, position.maxHeight, choices.length]);
  function show() {
    setQuery('');
    setActive(
      Math.max(
        0,
        options.findIndex((item) => item.value === value),
      ),
    );
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function choose(next: string) {
    if (next !== value) validation?.clear();
    onChange(next);
    close();
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement | HTMLButtonElement>) {
    if (event.nativeEvent.isComposing) return;
    const action = selectKeyAction(event.key, open, index, choices.length);
    if (action === undefined) return;
    event.preventDefault();
    if (action === 'close') {
      event.stopPropagation();
      close();
    } else if (action === 'open') show();
    else if (action === 'choose') {
      if (choices[index]) choose(choices[index].value);
    } else setActive(action);
  }
  return (
    <div
      className="app-select"
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !popup.current?.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <span className={hideLabel ? 'visually-hidden' : 'field-label'} id={`${id}-label`}>
        {label}
      </span>
      <button
        ref={trigger}
        name={validation?.name}
        data-select-label={validation && label}
        aria-invalid={validation?.error ? true : undefined}
        aria-describedby={validation?.error ? `${id}-error` : undefined}
        type="button"
        className="select-trigger"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={searchable ? undefined : activeId}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={keyDown}
      >
        <span title={selectedOption?.label}>
          {selectedLabel ?? selectedOption?.label ?? translate('ui.notSelected')}
        </span>
        <Chevron />
      </button>
      {validation?.error && (
        <small id={`${id}-error`} className="field-error" role="alert">
          {validation.error}
        </small>
      )}
      {open &&
        createPortal(
          <div
            ref={popup}
            className="counterparty-options select-popup"
            style={{ position: 'fixed', ...position, zIndex: 1000 }}
            role="listbox"
            id={id}
            aria-labelledby={`${id}-label`}
          >
            {searchable && (
              <input
                className="select-search"
                ref={search}
                role="combobox"
                aria-expanded={true}
                aria-controls={id}
                aria-autocomplete="list"
                aria-activedescendant={activeId}
                aria-label={translate('ui.search', { label })}
                placeholder={translate('ui.codeName')}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={keyDown}
              />
            )}
            {searchable && !choices.length && <p className="hint">{translate('ui.noMatches')}</p>}
            {choices.map((item, optionIndex) => (
              <button
                type="button"
                role="option"
                ref={optionIndex === index ? activeOption : null}
                id={`${id}-${optionIndex}`}
                key={item.value}
                aria-selected={item.value === value}
                tabIndex={-1}
                className={optionIndex === index ? 'active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>,
          // Модальный dialog делает содержимое body вне себя инертным.
          trigger.current?.closest('dialog') ?? document.body,
        )}
    </div>
  );
}
