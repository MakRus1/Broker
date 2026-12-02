import { CardNavigation } from '../../../shared/ui/CardNavigation';
import { RecordPage } from '../../../shared/ui/record/RecordPage';
import { sharedRouteDirection } from '../../routes/SharedRouteDetails';
import { registryValueLabel } from '../../registry/registryLabels';
import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../../shared/api/session';
import { request } from '../../../shared/api/http';
import { RecordHeading, RecordSection } from '../../../shared/ui/record/RecordLayout';
import { ChangeHistory } from '../../../shared/ui/record/ChangeHistory';
import { EmployeeName } from '../../../shared/profile/EmployeeName';
import { useLocalization } from '../../localization/Localization';
import type { Inquiry } from '../types';
import type { Rfq } from './types';
import { RfqEditor } from './RfqEditor';
import { RfqDetails } from './RfqDetails';
import { historySubjectName, rfqHistoryFields, rfqHistoryFormat } from '../SalesHistory';
import './rfq.css';

/** Редакция запроса ставок из истории: загружается по кнопке. */
function RfqRevision({
  id,
  revision,
  session,
}: {
  id: string;
  revision: number;
  session: Session;
}) {
  const { translate } = useLocalization();
  const [value, setValue] = useState<Rfq>();
  const [error, setError] = useState('');
  if (value) return <RfqDetails value={value} />;
  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button
        onClick={() => {
          setError('');
          request<{ item: Rfq }>('/api/v1/sales/rfqs/revision', session, { id, revision })
            .then((result) => setValue(result.item))
            .catch((e) => setError((e as Error).message));
        }}
      >
        {translate('rfq.openVersion')}
      </button>
    </>
  );
}

export function RfqPage({
  route,
  session,
  onTitle,
}: {
  route: string;
  session: Session;
  onTitle: (title: string) => void;
}) {
  const id = route.split('/')[2];
  const { translate, locale } = useLocalization();
  const [value, setValue] = useState<Rfq>();
  const [inquiry, setInquiry] = useState<Inquiry>();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('main');
  const [error, setError] = useState('');
  const title = useRef(onTitle);
  title.current = onTitle;
  useEffect(() => {
    const c = new AbortController();
    request<{ item: Rfq }>('/api/v1/sales/rfqs/get', session, { id }, c.signal)
      .then(async ({ item }) => {
        setValue(item);
        title.current(item.input.title);
        const result = await request<{ item: Inquiry }>(
          '/api/v1/sales/inquiries/get',
          session,
          { id: item.input.inquiry_id },
          c.signal,
        );
        setInquiry(result.item);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [session, id]);

  return (
    <RecordPage className="sales-workbench">
      <RecordHeading
        kind={translate('rfq.title')}
        title={value?.input.title ?? translate('common.loading')}
        status={value ? translate(`rfq.status.${value.input.status}`) : ''}
        metadata={
          value && (
            <>
              <a href={`#/inquiries/${value.input.inquiry_id}`}>{value.inquiry_number}</a>
              <span> · {translate('sales.revision', { revision: value.revision })}</span>
            </>
          )
        }
        actions={
          !editing &&
          inquiry &&
          !inquiry.shipment_id &&
          !inquiry.converting &&
          session.permissions.includes('sales.write') ? (
            <button className="primary" onClick={() => setEditing(true)}>
              {translate('sales.edit')}
            </button>
          ) : undefined
        }
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {value &&
        inquiry &&
        (editing ? (
          <RfqEditor
            key={value.revision}
            value={value}
            inquiry={inquiry}
            session={session}
            onCancel={() => setEditing(false)}
            onSaved={(v) => {
              setValue(v);
              title.current(v.input.title);
              setEditing(false);
            }}
          />
        ) : (
          <>
            <CardNavigation tabsRole="tablist">
              <button role="tab" aria-selected={tab === 'main'} onClick={() => setTab('main')}>
                {translate('sales.main')}
              </button>
              <button
                role="tab"
                aria-selected={tab === 'history'}
                onClick={() => setTab('history')}
              >
                {translate('sales.history')}
              </button>
            </CardNavigation>
            {tab === 'main' ? (
              <RecordSection title={translate('rfq.quotes')}>
                <dl className="rfq-card-meta">
                  <div>
                    <dt>{translate('rfq.segment')}</dt>
                    <dd>
                      {registryValueLabel('mode', value.route_segment.type, locale)} ·{' '}
                      {sharedRouteDirection(value.route_segment, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt>{translate('rfq.responsible')}</dt>
                    <dd>
                      <EmployeeName session={session} subject={value.input.responsible_subject} />
                    </dd>
                  </div>
                  <div>
                    <dt>{translate('rfq.answerBy')}</dt>
                    <dd>
                      {value.input.answer_by
                        ? new Date(`${value.input.answer_by}T12:00:00`).toLocaleDateString(locale)
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <RfqDetails value={value} showRoute={false} />
              </RecordSection>
            ) : (
              <ChangeHistory
                url="/api/v1/sales/rfqs/history"
                id={id}
                session={session}
                kind={translate('rfq.kind')}
                labels={rfqHistoryFields}
                format={rfqHistoryFormat}
                subjects={{
                  rfq_quote: {
                    label: 'rfq.quote',
                    name: (quote, changes) =>
                      historySubjectName(
                        quote,
                        changes,
                        'title',
                        value.input.quotes.find((item) => item.id === quote)?.title,
                      ),
                  },
                }}
                details={(event) => (
                  <RfqRevision
                    key={event.revision}
                    id={id}
                    revision={event.revision}
                    session={session}
                  />
                )}
                version={value.revision}
              />
            )}
          </>
        ))}
    </RecordPage>
  );
}
