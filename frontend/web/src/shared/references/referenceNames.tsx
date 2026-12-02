import { useCallback, useEffect, useState } from 'react';
import { useLocalization } from '../../features/localization/Localization';
import { ApiError, request } from '../api/http';
import type { Session } from '../api/session';

// Справочники, из которых документы берут подписи: Finance хранит только идентификаторы.
export type ReferenceKind = 'counterparties' | 'contracts';
type ReferenceItem = { id: string; name?: string; number?: string };
const sources: Record<ReferenceKind, string> = {
  counterparties: '/api/v1/counterparties/list',
  contracts: '/api/v1/contracts/list',
};
const unavailableKeys = {
  counterparties: 'lookup.counterpartyUnavailable',
  contracts: 'lookup.contractUnavailable',
} as const;
const pageSize = 100;

// Bound to the session object: names are not persisted or shared between sessions.
// null — записи нет или справочник недоступен пользователю.
const directories = new WeakMap<Session, Record<ReferenceKind, Map<string, string | null>>>();
function directory(session: Session, kind: ReferenceKind) {
  let known = directories.get(session);
  if (!known)
    directories.set(session, (known = { counterparties: new Map(), contracts: new Map() }));
  return known[kind];
}

export function cachedReferenceName(session: Session, kind: ReferenceKind, id: string) {
  return directory(session, kind).get(id);
}

// Выбранная в поле запись сразу показывает подпись без повторного запроса.
export function rememberReferenceName(
  session: Session,
  kind: ReferenceKind,
  id: string,
  name: string,
) {
  directory(session, kind).set(id, name);
}

export async function loadReferenceNames(
  session: Session,
  kind: ReferenceKind,
  ids: Iterable<string | null | undefined>,
  signal?: AbortSignal,
) {
  const known = directory(session, kind);
  const missing = [...new Set([...ids].filter((id): id is string => !!id && !known.has(id)))];
  for (let start = 0; start < missing.length; start += pageSize) {
    const chunk = missing.slice(start, start + pageSize);
    let items: ReferenceItem[] = [];
    try {
      items = (
        await request<{ items: ReferenceItem[] }>(
          sources[kind],
          session,
          { filters: [{ field: 'id', values: chunk }], limit: pageSize },
          signal,
        )
      ).items;
    } catch (error) {
      // Без права на справочник документ всё равно открывается, вместо имени — «недоступен».
      if (!(error instanceof ApiError) || error.status !== 403) throw error;
    }
    if (signal?.aborted) return;
    for (const id of chunk) known.set(id, null);
    for (const item of items)
      known.set(item.id, (kind === 'contracts' ? item.number : item.name) ?? null);
  }
}

// Имена по id для страницы: перерисовывает компонент, когда справочник ответил.
export function useReferenceNames(
  session: Session,
  kind: ReferenceKind,
  ids: readonly (string | null | undefined)[],
) {
  const { translate } = useLocalization();
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const key = [...new Set(ids.filter((id): id is string => !!id))].sort().join(',');
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    setFailed(false);
    loadReferenceNames(session, kind, key.split(','), controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setVersion((old) => old + 1);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [session, kind, key]);
  return useCallback(
    (id: string | null | undefined) => {
      if (!id) return '';
      const name = cachedReferenceName(session, kind, id);
      if (name) return name;
      return name === null || failed
        ? translate(unavailableKeys[kind])
        : translate('common.loading');
    },
    // version: имена в кэше появились после ответа справочника.
    [session, kind, failed, translate, version],
  );
}

// Подпись одного документа: контрагент, юрлицо или номер договора.
export function ReferenceName({
  session,
  kind,
  id,
}: {
  session: Session;
  kind: ReferenceKind;
  id: string | null | undefined;
}) {
  return <>{useReferenceNames(session, kind, [id])(id)}</>;
}
