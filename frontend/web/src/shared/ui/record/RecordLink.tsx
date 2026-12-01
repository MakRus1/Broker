import { useEffect, useState } from 'react';
import { request } from '../../api/http';
import type { Session } from '../../api/session';
import { useLocalization } from '../../../features/localization/Localization';

/** Как найти запись по id: ручка чтения, её тело, подпись и адрес карточки. */
export interface RecordLinkSource {
  url: string;
  body: (id: string) => Record<string, string>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  name: (result: any) => string | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  href?: (result: any, id: string) => string;
}

/** Ссылка на запись по id с её текущим названием; без доступа — id. */
export function RecordLink({
  id,
  session,
  source,
}: {
  id: string;
  session: Session;
  source: RecordLinkSource;
}) {
  const { translate } = useLocalization();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [result, setResult] = useState<any>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setFailed(false);
    request(source.url, session, source.body(id), controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, session, source]);
  if (failed) return <span title={translate('filter.unavailable')}>{id}</span>;
  if (!result) return <>{translate('common.loading')}</>;
  const name = source.name(result) ?? id;
  const href = source.href?.(result, id);
  return href ? <a href={href}>{name}</a> : <>{name}</>;
}
