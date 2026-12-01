import './registryControls.css';
import {
  hasRegistryValueLabels,
  localizeRegistryFields,
  registryValueLabel,
} from './registryLabels';
import { useLocalization } from '../localization/Localization';
import { translate as translateMessage, type Locale } from '../../../../shared/i18n/catalog';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { request } from '../../shared/api/http';
import { type Session } from '../../shared/api/session';
import { DateInput } from '../../shared/dates/DateInput';
import {
  filterRequest,
  formatScaledNumber,
  numberOperators,
  parseScaledNumber,
  replaceFilters,
  splitFilterValues,
  moneyConditionsLimit,
  type ColumnFilter,
  type MoneyCondition,
  type NumberCondition,
  type NumberOperator,
  type RegistryField,
  type RegistryFieldMetadata,
  type RegistryValue,
} from './registryFilters';

export interface ColumnFilterController {
  fields: RegistryField[];
  filters: ColumnFilter[];
  sort: string;
  descending: boolean;
  failure: string;
  scope?: (field: RegistryField) => string;
  change: (filters: ColumnFilter[]) => void;
  order: (field: string, descending: boolean) => void;
  values: (
    field: RegistryField,
    search: string,
    after?: string,
    signal?: AbortSignal,
  ) => Promise<{ values: RegistryValue[]; next_after?: string }>;
}
export function useColumnFilters({
  registry,
  session,
  query,
  onChange,
  onSort,
}: {
  registry: string;
  session?: Session | null;
  query: object & { filters?: ColumnFilter[]; sort: string; descending: boolean };
  onChange: (filters: ColumnFilter[]) => void;
  onSort: (field: string, descending: boolean) => void;
}): ColumnFilterController {
  const { translate, locale } = useLocalization();
  const [fields, setFields] = useState<RegistryFieldMetadata[]>([]);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    setFailure('');
    request<{ fields: RegistryFieldMetadata[] }>(
      `/api/v1/${registry}/filter-values`,
      session ?? undefined,
      { registry: {} },
      controller.signal,
    )
      .then((result) => setFields(result.fields))
      .catch((error) => {
        if (!controller.signal.aborted) setFailure(error.message);
      });
    return () => controller.abort();
  }, [registry, session]);
  const load = useCallback(
    async (field: RegistryField, search: string, after?: string, signal?: AbortSignal) => {
      const body = { ...query, filters: filterRequest(query.filters) };
      const endpoint = `/api/v1/${registry}/filter-values`;
      const source = field.lookup;
      const sourceRequest = async (ids?: string[], cursor?: unknown) => {
        if (source === 'employees') {
          const result = await request<{ items: { subject: string; display_name: string }[] }>(
            '/api/organizations/employees/list',
            session ?? undefined,
            { query: search || undefined, limit: 100 },
            signal,
          );
          return {
            items: result.items
              .filter((item) => !ids || ids.includes(item.subject))
              .map((item) => ({ id: item.subject, number: item.display_name })),
            next_cursor: undefined,
          };
        }
        if (source === 'transportations') {
          const result = await request<{
            items: { id: string; container_number: string | null }[];
            next_cursor?: unknown;
          }>(
            '/api/v1/transportations/list',
            session ?? undefined,
            {
              limit: 40,
              sort: 'container_number',
              filters: ids
                ? [{ field: 'id', values: ids }]
                : search
                  ? [{ field: 'container_number', query: search }]
                  : undefined,
              ...(cursor ? { cursor } : {}),
            },
            signal,
          );
          return {
            items: result.items.map((item) => ({
              id: item.id,
              number: item.container_number || translate('filter.noNumber'),
            })),
            next_cursor: result.next_cursor,
          };
        }
        if (source === 'shipments')
          return request<{ items: { id: string; number: string }[]; next_cursor?: unknown }>(
            '/api/v1/shipments/list',
            session ?? undefined,
            {
              limit: 40,
              ...(ids
                ? { filters: [{ field: 'id', values: ids }] }
                : { filters: search ? [{ field: 'number', query: search }] : undefined }),
              ...(cursor ? { cursor } : {}),
              sort: 'number',
            },
            signal,
          );
        const response = await request<{
          items: { id: string; name: string }[];
          next_cursor?: unknown;
        }>(
          '/api/v1/counterparties/list',
          session ?? undefined,
          {
            limit: 100,
            filters: ids
              ? [{ field: 'id', values: ids }]
              : search
                ? [{ field: 'search', query: search }]
                : undefined,
            ...(cursor ? { cursor } : {}),
            sort: 'name',
          },
          signal,
        );
        return {
          items: response.items.map((value) => ({ id: value.id, number: value.name })),
          next_cursor: response.next_cursor,
        };
      };
      if (source && search) {
        const found = await sourceRequest(undefined, after ? JSON.parse(after) : undefined);
        const labels = Object.fromEntries(found.items.map((item) => [item.id, item.number]));
        const available = await request<{ values: RegistryValue[] }>(
          endpoint,
          session ?? undefined,
          {
            registry: body,
            field: field.id,
            candidates: found.items.map((value) => value.id),
            limit: 100,
          },
          signal,
        );
        return {
          values: available.values.map((value) => ({
            ...value,
            label: labels[value.value] ?? value.label,
          })),
          next_after: found.next_cursor ? JSON.stringify(found.next_cursor) : undefined,
        };
      }
      const response = await request<{ values: RegistryValue[]; next_after?: string }>(
        endpoint,
        session ?? undefined,
        { registry: body, field: field.id, query: search || undefined, after, limit: 40 },
        signal,
      );
      if (source && response.values.length) {
        const found = await sourceRequest(response.values.map((value) => value.value));
        const labels = Object.fromEntries(found.items.map((item) => [item.id, item.number]));
        return {
          ...response,
          values: response.values.map((value) => ({
            ...value,
            label: labels[value.value] ?? translate('filter.unavailable'),
          })),
        };
      }
      return response;
    },
    [query, registry, session, locale],
  );
  return {
    fields: localizeRegistryFields(fields, locale, registry),
    filters: query.filters ?? [],
    sort: query.sort,
    descending: query.descending,
    failure,
    change: onChange,
    order: onSort,
    values: load,
  };
}
function valueLabel(field: RegistryField, value: string, label?: string, locale: Locale = 'ru') {
  const translate = (key: Parameters<typeof translateMessage>[1]) => translateMessage(locale, key);
  if (!value) return translate('filter.empty');
  if (field.id === 'archived')
    return value === 'true' ? translate('filter.archived') : translate('filter.active');
  if (field.kind === 'boolean')
    return value === 'true' ? translate('filter.yes') : translate('filter.no');
  const translated = registryValueLabel(field.id, value, locale);
  if (translated) return translated;
  return label || value;
}
export function filterLabel(
  field: RegistryField | undefined,
  filter: ColumnFilter,
  locale: Locale = 'ru',
) {
  const translate = (key: Parameters<typeof translateMessage>[1]) => translateMessage(locale, key);
  if (filter.empty !== undefined)
    return filter.empty ? translate('filter.empty') : translate('filter.filled');
  if (filter.query !== undefined)
    return translateMessage(locale, 'filter.query', { query: filter.query });
  if (filter.date_from || filter.date_to)
    return `${filter.date_from?.toDisplayString() ?? '…'} — ${filter.date_to?.toDisplayString() ?? '…'}`;
  if (filter.number) return numberLabel(filter.number, field?.scale, locale);
  if (filter.money) return moneyLabel(filter.money, field?.scale, locale);
  return (
    filter.values
      ?.map((value) =>
        field
          ? valueLabel(field, value, filter.labels?.[value], locale)
          : (filter.labels?.[value] ?? value),
      )
      .join(', ') ?? ''
  );
}
function numberLabel(condition: NumberCondition, scale = 0, locale: Locale = 'ru') {
  const format = (value: number) => formatScaledNumber(value, scale, locale);
  if (condition.op === 'between')
    return `${format(condition.value)} — ${format(condition.to ?? condition.value)}`;
  const sign = { eq: '=', lt: '<', le: '≤', gt: '>', ge: '≥' }[condition.op];
  return `${sign} ${format(condition.value)}`;
}
function moneyLabel(conditions: MoneyCondition[], scale = 0, locale: Locale = 'ru') {
  return conditions
    .map((condition) =>
      [
        condition.currency ?? translateMessage(locale, 'filter.anyCurrency'),
        condition.number ? numberLabel(condition.number, scale, locale) : '',
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join(` ${translateMessage(locale, 'filter.or')} `);
}
export function RegistryFilterToolbar({
  controller,
  onOpen,
  hidden,
  extraEntries = [],
  children,
}: {
  extraEntries?: { id: string; label: string; onOpen: (anchor: HTMLElement) => void }[];
  children?: ReactNode;
  controller: ColumnFilterController;
  onOpen: (fields: string[], anchor: HTMLElement) => void;
  hidden: Set<string>;
}) {
  const { translate, locale } = useLocalization();
  const [picker, setPicker] = useState(false);
  return (
    <div className="registry-filter-toolbar">
      <div className="registry-filter-picker">
        <button type="button" aria-expanded={picker} onClick={() => setPicker(!picker)}>
          {translate('filter.filters')}
          {controller.filters.length ? ` · ${controller.filters.length}` : ''}
        </button>
        {picker && (
          <div className="registry-field-picker">
            {extraEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={(event) => {
                  setPicker(false);
                  entry.onOpen(
                    event.currentTarget.parentElement!.parentElement!.querySelector('button')!,
                  );
                }}
              >
                {entry.label}
              </button>
            ))}
            {controller.fields.map((field) => (
              <button
                key={field.id}
                type="button"
                onClick={(event) => {
                  setPicker(false);
                  onOpen(
                    [field.id],
                    event.currentTarget.parentElement!.parentElement!.querySelector('button')!,
                  );
                }}
              >
                {field.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {controller.filters.map((filter) => (
        <div className="registry-filter-chip" key={filter.field}>
          <button
            type="button"
            title={filterLabel(
              controller.fields.find((field) => field.id === filter.field),
              filter,
              locale,
            )}
            onClick={(event) => onOpen([filter.field], event.currentTarget)}
          >
            {controller.fields.find((field) => field.id === filter.field)?.label ?? filter.field}:{' '}
            {filterLabel(
              controller.fields.find((field) => field.id === filter.field),
              filter,
              locale,
            )}
            {hidden.has(filter.field) ? translate('filter.hidden') : ''}
          </button>
          <button
            type="button"
            aria-label={translate('filter.resetOne', {
              field:
                controller.fields.find((field) => field.id === filter.field)?.label ?? filter.field,
            })}
            onClick={() =>
              controller.change(controller.filters.filter((value) => value.field !== filter.field))
            }
          >
            ×
          </button>
        </div>
      ))}
      {children}
      {controller.fields.some((field) => field.id === controller.sort) && (
        <span className="registry-sort-summary">
          {translate('filter.order')}{' '}
          {controller.fields.find((field) => field.id === controller.sort)?.label}{' '}
          {controller.descending ? '↓' : '↑'}
          {hidden.has(controller.sort) ? translate('filter.hidden') : ''}
        </span>
      )}
      {controller.filters.length > 0 && (
        <button type="button" className="link" onClick={() => controller.change([])}>
          {translate('filter.reset')}
        </button>
      )}
      {controller.failure && (
        <p className="error" role="alert">
          {controller.failure}
        </p>
      )}
    </div>
  );
}
export function RegistryFilterEditor({
  controller,
  fields,
  anchor,
  onClose,
  header,
  onDraftChange,
  titleOverride,
}: {
  controller: ColumnFilterController;
  fields: string[];
  anchor: HTMLElement;
  onClose: () => void;
  header?: ReactNode;
  onDraftChange?: (filters: ColumnFilter[]) => void;
  titleOverride?: string;
}) {
  const { translate } = useLocalization();
  const ref = useRef<HTMLDivElement>(null);
  const title = useId();
  const [draft, setDraft] = useState(
    controller.filters.filter((filter) => fields.includes(filter.field)),
  );
  const [failure, setFailure] = useState('');
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const node = ref.current!;
    node.showPopover();
    const rect = anchor.getBoundingClientRect();
    const popup = node.getBoundingClientRect();
    // Привязываемся к заголовку только при открытии. Изменение содержимого
    // и прокрутка страницы не должны переносить редактируемое окно.
    const initialLeft = rect.left;
    const initialTop = Math.max(
      12,
      Math.min(rect.bottom + 8, window.innerHeight - popup.height - 12),
    );
    function position() {
      const bounds = node.getBoundingClientRect();
      const top = Math.max(12, Math.min(initialTop, window.innerHeight - bounds.height - 12));
      node.style.left = `${Math.max(12, Math.min(initialLeft, window.innerWidth - bounds.width - 12))}px`;
      node.style.top = `${top}px`;
      node.style.maxHeight = `calc(100dvh - ${top + 12}px)`;
    }
    position();
    window.addEventListener('resize', position);
    function outside(event: PointerEvent) {
      if (!node.contains(event.target as Node) && !anchor.contains(event.target as Node)) close();
    }
    function scroll(event: Event) {
      // Прокрутка списка значений не закрывает окно; прокрутка таблицы — закрывает.
      if (event.target instanceof Node && node.contains(event.target)) return;
      close();
    }
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', position);
    };
  }, [anchor]);
  const selected = controller.fields.filter((field) => fields.includes(field.id));
  return createPortal(
    <div
      ref={ref}
      popover="manual"
      role="dialog"
      aria-labelledby={title}
      className="registry-filter-popover"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
          anchor.focus();
        }
      }}
    >
      <div className="registry-filter-title">
        <h2 id={title}>
          {titleOverride ?? (selected.length === 1 ? selected[0].label : translate('filter.title'))}
        </h2>
        <button type="button" aria-label={translate('filter.close')} onClick={onClose}>
          ×
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.some((filter) => (filter.values?.length ?? 0) > 200)) {
            setFailure(translate('filter.limit'));
            return;
          }
          if (
            draft.some(
              (filter) =>
                filter.date_from &&
                filter.date_to &&
                filter.date_from.toString() > filter.date_to.toString(),
            )
          ) {
            setFailure(translate('filter.range'));
            return;
          }
          if (
            draft
              .flatMap((filter) => [
                filter.number,
                ...(filter.money ?? []).map((condition) => condition.number),
              ])
              .some((number) => number?.to !== undefined && number.to < number.value)
          ) {
            setFailure(translate('filter.numberRange'));
            return;
          }
          controller.change(
            replaceFilters(
              controller.filters,
              fields,
              draft.filter(
                (value) =>
                  value.empty !== undefined ||
                  value.values?.length ||
                  value.query?.trim() ||
                  value.number ||
                  value.money?.length ||
                  value.date_from ||
                  value.date_to,
              ),
            ),
          );
          onClose();
        }}
      >
        {header}
        <div className="registry-filter-scroll">
          {selected.map((field, index) => (
            <FilterSection
              primary={index === 0}
              grouped={selected.length > 1}
              key={field.id}
              controller={controller}
              field={field}
              value={draft.find((filter) => filter.field === field.id)}
              onChange={(value) => {
                const next = replaceFilters(draft, [field.id], value ? [value] : []);
                setDraft(next);
                onDraftChange?.(next);
              }}
            />
          ))}
        </div>
        {failure && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
        <div className="registry-filter-actions">
          <button
            type="button"
            onClick={() => {
              setDraft([]);
              onDraftChange?.([]);
            }}
          >
            {translate('filter.clear')}
          </button>
          <button className="primary" type="submit">
            {translate('filter.apply')}
          </button>
        </div>
      </form>
    </div>,
    anchor.closest('dialog') ?? document.body,
  );
}
function FilterSection({
  primary,
  grouped,
  controller,
  field,
  value,
  onChange,
}: {
  primary: boolean;
  grouped: boolean;
  controller: ColumnFilterController;
  field: RegistryField;
  value?: ColumnFilter;
  onChange: (value?: ColumnFilter) => void;
}) {
  const { locale } = useLocalization();
  const [expanded, setExpanded] = useState(primary);
  if (!grouped)
    return <FieldEditor controller={controller} field={field} value={value} onChange={onChange} />;
  return (
    <details
      className="registry-filter-section"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <svg
          viewBox="0 0 20 20"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <path d="m7 4 6 6-6 6" />
        </svg>
        <span>{field.label}</span>
        {value && (
          <small title={filterLabel(field, value, locale)}>
            {filterLabel(field, value, locale)}
          </small>
        )}
      </summary>
      {expanded && (
        <FieldEditor controller={controller} field={field} value={value} onChange={onChange} />
      )}
    </details>
  );
}
function FieldEditor({
  controller,
  field,
  value,
  onChange,
}: {
  controller: ColumnFilterController;
  field: RegistryField;
  value?: ColumnFilter;
  onChange: (value?: ColumnFilter) => void;
}) {
  const { translate, locale } = useLocalization();
  const [mode, setMode] = useState(
    value?.query !== undefined ? 'contains' : value?.empty !== undefined ? 'empty' : 'values',
  );
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<RegistryValue[]>([]);
  const [next, setNext] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [paste, setPaste] = useState('');
  const [labels, setLabels] = useState<Record<string, string>>(value?.labels ?? {});
  const valuesScope = controller.scope?.(field);
  // Коды с подписями на фронте ищем по подписи на месте: сервис знает только коды.
  const localSearch = field.kind === 'values' && !field.lookup && hasRegistryValueLabels(field.id);
  const serverSearch = localSearch ? '' : search;
  useEffect(() => {
    if (
      field.kind === 'date' ||
      field.kind === 'boolean' ||
      field.kind === 'number' ||
      field.kind === 'money'
    )
      return;
    if (mode !== 'values') return;
    const controllerAbort = new AbortController();
    const timer = setTimeout(
      () => void load(undefined, controllerAbort.signal),
      serverSearch ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      controllerAbort.abort();
    };
  }, [serverSearch, field.id, mode, valuesScope]);
  async function load(after?: string, signal?: AbortSignal) {
    setBusy(true);
    setFailure('');
    try {
      const result = await controller.values(field, serverSearch, after, signal);
      if (signal?.aborted) return;
      setPage((old) => (after ? [...old, ...result.values] : result.values));
      setNext(result.next_after);
      setLabels((old) => ({
        ...old,
        ...Object.fromEntries(result.values.map((value) => [value.value, value.label])),
      }));
    } catch (error) {
      if (!signal?.aborted)
        setFailure(error instanceof Error ? error.message : translate('filter.loadError'));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }
  const chosen = value?.values ?? [];
  function setValues(values: string[]) {
    values = [
      ...new Set(field.case_insensitive ? values.map((value) => value.toLowerCase()) : values),
    ];
    onChange(
      values.length
        ? {
            field: field.id,
            values,
            labels: Object.fromEntries(values.map((value) => [value, labels[value] ?? value])),
          }
        : undefined,
    );
  }
  function toggle(option: RegistryValue) {
    const values = chosen.includes(option.value)
      ? chosen.filter((value) => value !== option.value)
      : [...chosen, option.value];
    setLabels((old) => ({ ...old, [option.value]: option.label }));
    onChange(
      values.length
        ? { field: field.id, values, labels: { ...labels, [option.value]: option.label } }
        : undefined,
    );
  }
  const values =
    field.kind === 'boolean'
      ? [
          { value: 'true', label: '' },
          { value: 'false', label: '' },
        ]
      : localSearch && search.trim()
        ? page.filter((option) =>
            valueLabel(field, option.value, option.label, locale)
              .toLocaleLowerCase(locale)
              .includes(search.trim().toLocaleLowerCase(locale)),
          )
        : page;
  return (
    <fieldset className="registry-field-editor" aria-label={field.label}>
      {field.sortable && (
        <div className="registry-filter-sort">
          <span>{translate('filter.sort')}</span>
          <button
            type="button"
            onClick={() => controller.order(field.id, false)}
            aria-pressed={controller.sort === field.id && !controller.descending}
          >
            {translate('filter.asc')}
          </button>
          <button
            type="button"
            onClick={() => controller.order(field.id, true)}
            aria-pressed={controller.sort === field.id && controller.descending}
          >
            {translate('filter.desc')}
          </button>
        </div>
      )}
      {field.kind === 'values' && !field.lookup && !localSearch && (
        <div className="registry-filter-modes">
          <button
            type="button"
            aria-pressed={mode === 'values'}
            onClick={() => {
              setMode('values');
              onChange(undefined);
            }}
          >
            {translate('filter.values')}
          </button>
          <button
            type="button"
            aria-pressed={mode === 'contains'}
            onClick={() => {
              setMode('contains');
              onChange({ field: field.id, query: '' });
            }}
          >
            {translate('filter.containsMode')}
          </button>
        </div>
      )}
      {value?.empty === true ? (
        <p className="muted">{translate('filter.onlyEmpty')}</p>
      ) : field.kind === 'date' ? (
        <div className="registry-date-range">
          <label>
            {translate('filter.from')}
            <DateInput
              value={value?.date_from ?? null}
              onChange={(date) =>
                onChange({
                  ...value,
                  empty: undefined,
                  field: field.id,
                  date_from: date ?? undefined,
                })
              }
            />
          </label>
          <label>
            {translate('filter.to')}
            <DateInput
              value={value?.date_to ?? null}
              onChange={(date) =>
                onChange({
                  ...value,
                  empty: undefined,
                  field: field.id,
                  date_to: date ?? undefined,
                })
              }
            />
          </label>
        </div>
      ) : field.kind === 'number' ? (
        <NumberEditor field={field} value={value?.number} onChange={onChange} />
      ) : field.kind === 'money' ? (
        <MoneyEditor controller={controller} field={field} value={value} onChange={onChange} />
      ) : mode === 'contains' ? (
        <label>
          {translate('filter.contains')}
          <input
            type="search"
            maxLength={256}
            value={value?.query ?? ''}
            onChange={(event) =>
              onChange(
                event.target.value ? { field: field.id, query: event.target.value } : undefined,
              )
            }
          />
        </label>
      ) : (
        <>
          {field.kind !== 'boolean' && (
            <label>
              {translate('filter.search')}
              <input
                type="search"
                placeholder={translate('filter.placeholder')}
                value={search}
                maxLength={256}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          )}
          {chosen.length > 0 && (
            <div className="registry-selected-values">
              {chosen.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setValues(chosen.filter((value) => value !== option))}
                >
                  {valueLabel(field, option, labels[option], locale)} ×
                </button>
              ))}
            </div>
          )}
          <div className="registry-value-options" aria-busy={busy}>
            {values.map((option) => (
              <label key={option.value}>
                <input
                  type="checkbox"
                  checked={chosen.includes(option.value)}
                  onChange={() => toggle(option)}
                />
                <span>{valueLabel(field, option.value, option.label, locale)}</span>
              </label>
            ))}
          </div>
          {busy && (
            <p className="hint" role="status">
              {translate('filter.loading')}
            </p>
          )}
          {!busy && !values.length && !failure && (
            <p className="hint">{translate('filter.noValues')}</p>
          )}
          {failure && (
            <p className="error" role="alert">
              {failure}{' '}
              <button type="button" onClick={() => void load()}>
                {translate('filter.retry')}
              </button>
            </p>
          )}
          {next && (
            <button type="button" disabled={busy} onClick={() => void load(next)}>
              {translate('filter.more')}
            </button>
          )}
          {field.kind === 'values' && !field.lookup && !localSearch && (
            <details className="registry-paste-values">
              <summary>{translate('filter.paste')}</summary>
              <label>
                {translate('filter.pasteHint')}
                <textarea
                  rows={3}
                  value={paste}
                  onChange={(event) => setPaste(event.target.value)}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setValues([...new Set([...chosen, ...splitFilterValues(paste)])]);
                  setPaste('');
                }}
              >
                {translate('filter.addValues')}
              </button>
            </details>
          )}
        </>
      )}
      {field.kind !== 'boolean' &&
        (field.kind === 'date' ||
          field.kind === 'number' ||
          field.kind === 'money' ||
          field.kind === 'set' ||
          field.lookup ||
          mode !== 'values') && (
          <label className="registry-empty-option">
            <input
              type="checkbox"
              checked={value?.empty === true}
              onChange={(event) => {
                setMode(event.target.checked ? 'empty' : 'values');
                onChange(event.target.checked ? { field: field.id, empty: true } : undefined);
              }}
            />
            {translate('filter.empty')}
          </label>
        )}
      {value && (
        <button
          type="button"
          className="link"
          onClick={() => {
            onChange(undefined);
            setMode('values');
          }}
        >
          {translate('filter.remove')}
        </button>
      )}
    </fieldset>
  );
}
function NumberEditor({
  field,
  value,
  onChange,
}: {
  field: RegistryField;
  value?: NumberCondition;
  onChange: (value?: ColumnFilter) => void;
}) {
  const { translate, locale } = useLocalization();
  const scale = field.scale ?? 0;
  const shown = (number?: number) =>
    number === undefined
      ? ''
      : formatScaledNumber(number, scale, locale).replace(/[\s\u00a0]/g, '');
  const [op, setOp] = useState<NumberOperator>(value?.op ?? 'eq');
  const [from, setFrom] = useState(shown(value?.value));
  const [to, setTo] = useState(shown(value?.to));
  function update(nextOp: NumberOperator, nextFrom: string, nextTo: string) {
    setOp(nextOp);
    setFrom(nextFrom);
    setTo(nextTo);
    const lower = parseScaledNumber(nextFrom, scale);
    const upper = nextOp === 'between' ? parseScaledNumber(nextTo, scale) : undefined;
    if (lower === undefined || (nextOp === 'between' && upper === undefined)) {
      onChange(undefined);
      return;
    }
    onChange({
      field: field.id,
      number: { op: nextOp, value: lower, ...(upper !== undefined ? { to: upper } : {}) },
    });
  }
  const invalid = (text: string) =>
    text.trim() !== '' && parseScaledNumber(text, scale) === undefined;
  return (
    <div className="registry-number-filter">
      <label>
        {translate('filter.condition')}
        <select
          value={op}
          onChange={(event) => update(event.target.value as NumberOperator, from, to)}
        >
          {numberOperators.map((operator) => (
            <option key={operator} value={operator}>
              {translate(`filter.${operator}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {op === 'between' ? translate('filter.from') : translate('filter.value')}
        <input
          inputMode="decimal"
          value={from}
          aria-invalid={invalid(from)}
          onChange={(event) => update(op, event.target.value, to)}
        />
      </label>
      {op === 'between' && (
        <label>
          {translate('filter.to')}
          <input
            inputMode="decimal"
            value={to}
            aria-invalid={invalid(to)}
            onChange={(event) => update(op, from, event.target.value)}
          />
        </label>
      )}
      {(invalid(from) || (op === 'between' && invalid(to))) && (
        <p className="error" role="alert">
          {translate('filter.numberInvalid')}
        </p>
      )}
    </div>
  );
}

interface MoneyRow {
  key: number;
  currency: string;
  op: NumberOperator | '';
  from: string;
  to: string;
}
/**
 * Сумма фильтруется строками «валюта + условие»; строки объединяются через «или».
 * Пустая валюта — любая, пустое условие — любая сумма в выбранной валюте.
 */
function MoneyEditor({
  controller,
  field,
  value,
  onChange,
}: {
  controller: ColumnFilterController;
  field: RegistryField;
  value?: ColumnFilter;
  onChange: (value?: ColumnFilter) => void;
}) {
  const { translate, locale } = useLocalization();
  const scale = field.scale ?? 0;
  const shown = (number?: number) =>
    number === undefined
      ? ''
      : formatScaledNumber(number, scale, locale).replace(/[\s\u00a0]/g, '');
  const nextKey = useRef(0);
  const row = (condition: MoneyCondition = {}): MoneyRow => ({
    key: nextKey.current++,
    currency: condition.currency ?? '',
    op: condition.number?.op ?? '',
    from: shown(condition.number?.value),
    to: shown(condition.number?.to),
  });
  // Условие по числу из старого сохранённого вида открывается как строка без валюты.
  const [rows, setRows] = useState<MoneyRow[]>(() =>
    (value?.money ?? (value?.number ? [{ number: value.number }] : [{}])).map((item) => row(item)),
  );
  const [currencies, setCurrencies] = useState<string[]>([]);
  const currencyField = field.currency_field;
  const currencyScope = currencyField
    ? controller.scope?.(
        controller.fields.find((item) => item.id === currencyField) ?? {
          id: currencyField,
          kind: 'values',
          sortable: false,
          label: '',
        },
      )
    : undefined;
  useEffect(() => {
    if (!currencyField) return;
    const abort = new AbortController();
    const source = controller.fields.find((item) => item.id === currencyField) ?? {
      id: currencyField,
      kind: 'values' as const,
      sortable: false,
      label: '',
    };
    controller
      .values(source, '', undefined, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted)
          setCurrencies(result.values.map((item) => item.value).filter(Boolean));
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [currencyField, currencyScope]);
  const invalid = (text: string) =>
    text.trim() !== '' && parseScaledNumber(text, scale) === undefined;
  function condition(item: MoneyRow): MoneyCondition | undefined {
    let number: NumberCondition | undefined;
    if (item.op) {
      const lower = parseScaledNumber(item.from, scale);
      const upper = item.op === 'between' ? parseScaledNumber(item.to, scale) : undefined;
      if (lower === undefined || (item.op === 'between' && upper === undefined)) return undefined;
      number = { op: item.op, value: lower, ...(upper !== undefined ? { to: upper } : {}) };
    }
    if (!item.currency && !number) return undefined;
    return { ...(item.currency ? { currency: item.currency } : {}), ...(number ? { number } : {}) };
  }
  function update(next: MoneyRow[]) {
    setRows(next);
    const money = next.map(condition).filter((item): item is MoneyCondition => !!item);
    onChange(money.length ? { field: field.id, money } : undefined);
  }
  function change(key: number, patch: Partial<MoneyRow>) {
    update(rows.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }
  const options = [...new Set([...currencies, ...rows.map((item) => item.currency)])]
    .filter(Boolean)
    .sort();
  return (
    <div className="registry-money-filter">
      {rows.map((item, index) => (
        <div className="registry-money-row" key={item.key}>
          {index > 0 && <span className="registry-money-or">{translate('filter.or')}</span>}
          <label>
            {translate('filter.currency')}
            <select
              value={item.currency}
              onChange={(event) => change(item.key, { currency: event.target.value })}
            >
              <option value="">{translate('filter.anyCurrency')}</option>
              {options.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </label>
          <label>
            {translate('filter.condition')}
            <select
              value={item.op}
              onChange={(event) =>
                change(item.key, { op: event.target.value as NumberOperator | '' })
              }
            >
              <option value="">{translate('filter.anyAmount')}</option>
              {numberOperators.map((operator) => (
                <option key={operator} value={operator}>
                  {translate(`filter.${operator}`)}
                </option>
              ))}
            </select>
          </label>
          {item.op && (
            <label>
              {item.op === 'between' ? translate('filter.from') : translate('filter.value')}
              <input
                inputMode="decimal"
                value={item.from}
                aria-invalid={invalid(item.from)}
                onChange={(event) => change(item.key, { from: event.target.value })}
              />
            </label>
          )}
          {item.op === 'between' && (
            <label>
              {translate('filter.to')}
              <input
                inputMode="decimal"
                value={item.to}
                aria-invalid={invalid(item.to)}
                onChange={(event) => change(item.key, { to: event.target.value })}
              />
            </label>
          )}
          {rows.length > 1 && (
            <button
              type="button"
              className="link"
              aria-label={translate('filter.removeCondition')}
              onClick={() => update(rows.filter((other) => other.key !== item.key))}
            >
              ×
            </button>
          )}
          {(invalid(item.from) || (item.op === 'between' && invalid(item.to))) && (
            <p className="error" role="alert">
              {translate('filter.numberInvalid')}
            </p>
          )}
        </div>
      ))}
      {rows.length < moneyConditionsLimit && (
        <button type="button" onClick={() => setRows([...rows, row()])}>
          {translate('filter.addCondition')}
        </button>
      )}
    </div>
  );
}
