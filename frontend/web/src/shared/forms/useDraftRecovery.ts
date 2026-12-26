import { useEffect, useInsertionEffect, useRef, useState } from 'react';
import type { Session } from '../api/session';

const lifetime = 7 * 24 * 60 * 60 * 1000;
export type DraftEnvelope = { version: 1; revision: number; savedAt: number; value: unknown };
export function draftStorageKey(
  session: Pick<Session, 'actor' | 'organization_id'>,
  form: string,
  id: string,
) {
  return `broker:draft:v1:${encodeURIComponent(session.actor)}:${encodeURIComponent(session.organization_id)}:${form}:${id}`;
}
export function parseDraft(raw: string | null, now = Date.now()): DraftEnvelope | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    return value?.version === 1 &&
      Number.isSafeInteger(value.revision) &&
      value.revision >= 0 &&
      Number.isSafeInteger(value.savedAt) &&
      value.savedAt >= 0 &&
      value.savedAt <= now &&
      now - value.savedAt < lifetime &&
      value.value &&
      typeof value.value === 'object' &&
      !Array.isArray(value.value)
      ? value
      : null;
  } catch {
    return null;
  }
}
export function useDraftRecovery<T>({
  storageKey,
  revision,
  value,
  dirty,
  enabled,
  onRestore,
  revisionForDraft,
}: {
  storageKey: string;
  revision: number;
  value: T;
  dirty: boolean;
  enabled: boolean;
  onRestore: (raw: unknown) => void;
  revisionForDraft?: (raw: unknown) => number;
}) {
  const [loadedCandidate, setCandidate] = useState<DraftEnvelope | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [persisted, setPersisted] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const needsRead = useRef(true);
  const suppressed = useRef<string | undefined>(undefined);
  const lastWrite = useRef<{ revision: number; serialized: string } | null>(null);
  const candidate = loadedKey === storageKey ? loadedCandidate : null;
  const serialized = JSON.stringify(value);
  // Каждое открытие получает отдельный идентификатор, в том числе при возврате A → B → A.
  const [visit, setVisit] = useState({ storageKey });
  if (visit.storageKey !== storageKey) setVisit({ storageKey });
  const active = useRef({ visit, serialized });
  const useCommitEffect = typeof document === 'undefined' ? useEffect : useInsertionEffect;
  // Обновляем открытие и текст при коммите до layout-эффектов дочерних компонентов.
  // Приостановленный рендер сохраняет действия ещё видимой карточки.
  useCommitEffect(() => {
    active.current = { visit, serialized };
  }, [visit, serialized]);
  useEffect(() => {
    needsRead.current = true;
    setLoadedKey(null);
    setCandidate(null);
    setSaved(false);
    setPersisted(false);
    suppressed.current = undefined;
    lastWrite.current = null;
  }, [storageKey]);
  useEffect(() => {
    if (!needsRead.current) return;
    try {
      const raw = localStorage.getItem(storageKey);
      const draft = parseDraft(raw);
      if (raw && !draft) localStorage.removeItem(storageKey);
      setCandidate(draft);
      needsRead.current = false;
      setLoadedKey(storageKey);
      setFailed(false);
    } catch {
      // До успешного чтения нельзя считать, что у карточки нет черновика.
      setFailed(true);
    }
  }, [storageKey, serialized, revision, dirty, enabled]);
  useEffect(() => {
    if (loadedKey === storageKey && enabled && !candidate && !dirty && persisted) {
      try {
        localStorage.removeItem(storageKey);
        lastWrite.current = null;
        setPersisted(false);
      } catch {
        setFailed(true);
      }
      return;
    }
    if (
      loadedKey !== storageKey ||
      !enabled ||
      candidate ||
      !dirty ||
      suppressed.current === serialized ||
      (lastWrite.current?.revision === revision && lastWrite.current.serialized === serialized)
    )
      return;
    setSaved(false);
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ version: 1, revision, savedAt: Date.now(), value }),
      );
      lastWrite.current = { revision, serialized };
      setFailed(false);
      setPersisted(true);
    } catch {
      lastWrite.current = null;
      setFailed(true);
    }
  }, [storageKey, loadedKey, enabled, candidate, dirty, revision, serialized, persisted]);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 4000);
    return () => window.clearTimeout(timer);
  }, [saved]);
  function clear(showSaved: boolean) {
    if (active.current.visit !== visit) return;
    suppressed.current = active.current.serialized;
    lastWrite.current = null;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      setFailed(true);
    }
    setCandidate(null);
    setPersisted(false);
    if (showSaved) setSaved(true);
  }
  const expectedRevision =
    candidate && revisionForDraft ? revisionForDraft(candidate.value) : revision;
  return {
    candidate,
    stale: !!candidate && candidate.revision !== expectedRevision,
    failed,
    saved,
    persisted,
    discard: () => clear(false),
    markSaved: () => clear(true),
    restore() {
      if (active.current.visit !== visit) return;
      if (!candidate || candidate.revision !== expectedRevision) return;
      try {
        onRestore(candidate.value);
        setPersisted(true);
        setCandidate(null);
      } catch {
        setFailed(true);
      }
    },
  };
}
