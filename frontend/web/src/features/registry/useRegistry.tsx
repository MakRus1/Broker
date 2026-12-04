import { useCallback, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { request } from '../../shared/api/http';
import { type Session } from '../../shared/api/session';
import { AutoLoadMore } from '../../shared/ui/AutoLoadMore';
import { RegistryResultState } from '../../shared/ui/RegistryExperience';
import { RegistryHeading } from '../../shared/ui/RegistryHeading';
import { RegistryPage } from '../../shared/ui/RegistryPage';
import { useLocalization } from '../localization/Localization';
import { useColumnFilters } from './RegistryColumnFilters';
import { type RegistryCursor } from './registryCursor';
import {
  registryRequest,
  scopedFilters,
  type ColumnFilter,
  type RegistryScope,
} from './registryFilters';
import { preferenceKey, useRegistryPreference } from './registryPreferences';
import { RegistryTable, useRegistryColumns, type RegistryColumn } from './RegistryTable';
import { useRegistryPage } from './useRegistryPage';

export type RegistryQuery = {
  filters?: ColumnFilter[];
  // Группы фильтров маршрута (поставки и перевозки).
  route_filters?: { filters: ColumnFilter[] }[];
  sort: string;
  descending: boolean;
};
// Ответ ручки списка BFF: строки, готовые к показу, и справочники, не ответившие из-за сбоя.
type RegistryResponse<T> = {
  items: T[];
  next_cursor?: RegistryCursor | null;
  unavailable?: string[];
};

// Связки реестра: сохранённый запрос, загрузка страниц, фильтры столбцов и ошибка.
// Страница задаёт только то, что отличает реестр: адрес, тело запроса и колонки (в RegistryView).
export function useRegistry<T extends { id: string }, Query extends RegistryQuery>({
  registry,
  session,
  active,
  readable = true,
  refreshVersion = 0,
  preference,
  initialQuery,
  restoreQuery,
  scope,
  endpoint,
  params,
  pageSize = 50,
  onError,
}: {
  // Имя реестра в BFF: /api/v1/{registry}/filter-values.
  registry: string;
  session: Session;
  active: boolean;
  // Без права чтения реестр не запрашивает ни строки, ни каталог фильтров.
  readable?: boolean;
  refreshVersion?: number;
  // Ключ сохранённых колонок и запроса пользователя.
  preference: string;
  initialQuery: Query;
  restoreQuery: (raw: unknown) => Query;
  // Встроенный реестр (например, платежи контрагента): фильтры области скрыты и всегда применяются.
  scope?: RegistryScope;
  // Ручка списка BFF; тело — сохранённый запрос, params, фильтры с учётом области и курсор.
  endpoint: string;
  params?: Record<string, unknown>;
  pageSize?: number;
  onError?: (error: unknown) => void;
}) {
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const callbacks = useRef({ onError });
  callbacks.current = { onError };
  // Колонки общие для встроенных копий реестра, запрос — свой у каждой области.
  const queryKey = preferenceKey(
    session.subject,
    `${preference}${scope ? `:${scope.key}` : ''}`,
    'query',
  );
  const [query, setQuery] = useRegistryPreference(queryKey, initialQuery, restoreQuery);
  const paramsKey = JSON.stringify(params ?? {});
  const loadPage = useCallback(
    async (cursor: RegistryCursor | undefined, signal: AbortSignal) => {
      setFailure('');
      const response = await request<RegistryResponse<T>>(
        endpoint,
        session,
        registryRequest(query, {
          scope,
          params: JSON.parse(paramsKey) as Record<string, unknown>,
          limit: pageSize,
          cursor,
        }),
        signal,
      );
      setUnavailable(Boolean(response.unavailable?.length));
      return response;
    },
    [query, session, scope, refreshVersion, endpoint, paramsKey, pageSize],
  );
  const page = useRegistryPage({
    active: active && readable,
    refreshVersion: version + refreshVersion,
    loadPage,
    onError: (error) => {
      setFailure((error as Error).message);
      callbacks.current.onError?.(error);
    },
  });
  const all = useColumnFilters({
    registry,
    session: readable ? session : null,
    query: { ...query, ...params, filters: scopedFilters(query.filters, scope) },
    onChange: (filters) => setQuery((old) => ({ ...old, filters })),
    onSort: (sort, descending) => setQuery((old) => ({ ...old, sort, descending })),
  });
  const hidden = new Set(scope?.filters.map((filter) => filter.field));
  const filters = {
    ...all,
    fields: all.fields.filter((field) => !hidden.has(field.id)),
    filters: all.filters.filter((filter) => !hidden.has(filter.field)),
  };
  return {
    session,
    active,
    preference,
    queryKey,
    restoreQuery,
    query,
    setQuery,
    page,
    items: page.items,
    failure,
    // Подписи из части справочников не пришли: реестр показывает строки без них.
    unavailable,
    filters,
    // Меняется при обновлении реестра пользователем: страницы сбрасывают по нему выделение.
    version,
    refresh: () => setVersion((value) => value + 1),
  };
}

export type Registry<T extends { id: string }, Query extends RegistryQuery> = ReturnType<
  typeof useRegistry<T, Query>
>;

// Каркас реестра: заголовок со счётчиком, ошибка, таблица, пустое состояние и догрузка.
// page — отдельная страница (RegistryPage), иначе реестр встраивается секцией в карточку.
export function RegistryView<T extends { id: string }, Query extends RegistryQuery>({
  registry,
  columns,
  title,
  actions,
  emptyTitle,
  create,
  onOpen,
  page: standalone = false,
  hidden,
  className,
  children,
  selectionColumn,
  rowAttributes,
  customFilters,
  filterSummary,
}: {
  registry: Registry<T, Query>;
  columns: RegistryColumn<T>[];
  title?: string;
  actions?: ReactNode;
  emptyTitle: string;
  create?: { label: string; onClick: () => void };
  onOpen: (item: T) => void;
  page?: boolean;
  hidden?: boolean;
  className?: string;
  // Панели и диалоги страницы между заголовком и таблицей.
  children?: ReactNode;
  selectionColumn?: { header: ReactNode; render: (item: T) => ReactNode };
  rowAttributes?: (item: T) => HTMLAttributes<HTMLTableRowElement>;
  customFilters?: Parameters<typeof RegistryTable<T>>[0]['customFilters'];
  filterSummary?: ReactNode;
}) {
  const { translate } = useLocalization();
  const { session, query, setQuery, page, items, failure, filters, refresh } = registry;
  const columnState = useRegistryColumns(session.subject, registry.preference, columns, {
    preferenceKey: registry.queryKey,
    active: registry.active,
    query,
    apply: (raw) => setQuery(registry.restoreQuery(raw)),
  });
  const heading = (
    <RegistryHeading
      columns={columnState}
      title={title}
      count={page.count}
      loading={page.loading}
      onRefresh={refresh}
    >
      {actions}
    </RegistryHeading>
  );
  const content = (
    <>
      {children}
      {failure && items.length > 0 && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {registry.unavailable && (
        <p className="route-notice" role="status">
          {translate('registry.referencesUnavailable')}
        </p>
      )}
      <RegistryTable
        pageSource={page.source}
        items={items}
        columns={columnState}
        definitions={columns}
        filters={filters}
        customFilters={customFilters}
        filterSummary={filterSummary}
        selectionColumn={selectionColumn}
        rowAttributes={rowAttributes}
        sort={query.sort}
        descending={query.descending}
        onSort={(sort) =>
          setQuery((old) => ({
            ...old,
            sort,
            descending: old.sort === sort ? !old.descending : false,
          }))
        }
        onOpen={onOpen}
        emptyMessage={
          <RegistryResultState
            loading={page.loading}
            failed={Boolean(failure)}
            failureMessage={failure}
            filtered={Boolean(query.filters?.length || query.route_filters?.length)}
            title={emptyTitle}
            onRetry={refresh}
            onReset={() =>
              setQuery((old) => ({
                ...old,
                filters: [],
                ...(old.route_filters && { route_filters: [] }),
              }))
            }
            create={create}
          />
        }
      />
      <AutoLoadMore
        enabled={registry.active && !!page.more}
        loading={page.loading}
        failed={!!failure}
        onLoad={page.loadMore}
      />
    </>
  );
  if (standalone)
    return (
      <RegistryPage className={className} hidden={hidden} heading={heading}>
        <section className="surface registry-workbench-surface" aria-busy={page.loading}>
          {content}
        </section>
      </RegistryPage>
    );
  return (
    <section className={className ?? 'registry-workbench'} hidden={hidden}>
      {heading}
      {content}
    </section>
  );
}
