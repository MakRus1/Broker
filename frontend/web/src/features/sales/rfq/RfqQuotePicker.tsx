import type { IsoDate } from '../../../shared/api/bff';
import { api } from '../../../shared/api/bff';
import { quotationRouteState } from './quotationRoute';
import { QuotationRouteNotice } from './QuotationRouteNotice';
import { quotationUpdates } from './quotationUpdates';
import { QuotationChangePreview } from './QuotationChangePreview';
import { quotationLines } from './quotationImport';
import {
  importedQuotationKeys,
  quotationLineKey,
  quotationTotals,
  quotationServiceKey,
  selectQuotationAlternatives,
} from './quotationComparison';
import { RfqServiceComparison } from './RfqServiceComparison';
import { formatFixed } from '../../finance/services/serviceCharges';
import { sharedRouteDirection } from '../../routes/SharedRouteDetails';
import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../../shared/api/session';
import { request } from '../../../shared/api/http';
import { useLocalization } from '../../localization/Localization';
import type { Inquiry } from '../types';
import type { ProposalLine } from '../proposals';
import type { Rfq, ProposalSuggestionResult } from './types';
import './rfq.css';

export function RfqQuotePicker({
  inquiry,
  session,
  lines,
  calculationDate,
  onAdd,
  onUpdates,
}: {
  inquiry: Inquiry;
  session: Session;
  lines: ProposalLine[];
  calculationDate: IsoDate;
  onAdd: (lines: ProposalLine[], names: Record<string, string>) => void;
  onUpdates?: (count: number) => void;
}) {
  const { translate, locale } = useLocalization();
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const heading = root.current
      ?.closest('.record-workbench')
      ?.querySelector('.record-layout-heading');
    if (!heading) return;
    const update = () =>
      root.current?.style.setProperty(
        '--rfq-summary-top',
        `${heading.getBoundingClientRect().height + 16}px`,
      );
    const observer = new ResizeObserver(update);
    observer.observe(heading);
    update();
    return () => observer.disconnect();
  }, []);
  const [items, setItems] = useState<Rfq[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [automatic, setAutomatic] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<ProposalSuggestionResult>();
  const suggestionAbort = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    setAutomatic(false);
    setSuggesting(false);
    suggestionAbort.current?.abort();
    return () => suggestionAbort.current?.abort();
  }, [inquiry.id, calculationDate, session]);
  async function suggest() {
    suggestionAbort.current?.abort();
    const controller = new AbortController();
    suggestionAbort.current = controller;
    setSuggesting(true);
    setAutomatic(false);
    setError('');
    try {
      const result = await api(
        '/api/v1/sales/proposals/suggest',
        session,
        { inquiry_id: inquiry.id, calculation_date: calculationDate, strategy: 'minimum_purchase' },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setItems((previous) => [
        ...previous.filter(
          (item) => !result.items.some((current) => current.input.id === item.input.id),
        ),
        ...result.items,
      ]);
      setSelected(
        new Set(
          result.selected.map(
            (source) => `${source.rfq_id}:${source.revision}:${source.quote_id}:${source.line_id}`,
          ),
        ),
      );
      setSuggestion(result);
      setAutomatic(true);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setSuggesting(false);
    }
  }
  const [loading, setLoading] = useState(true);
  const alreadyImported = importedQuotationKeys(lines);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api('/api/v1/sales/rfqs/list', session, { id: inquiry.id }, controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setItems(items);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [session, inquiry.id]);

  const updates = quotationUpdates(lines, items, calculationDate, inquiry.route_segments);
  const attentionCount = lines.filter((line) => {
    const rfq = items.find((item) => item.input.id === line.quote_source?.rfq_id);
    return (
      rfq &&
      (rfq.revision > line.quote_source!.revision ||
        quotationRouteState(rfq, inquiry.route_segments) !== 'current')
    );
  }).length;
  useEffect(() => {
    onUpdates?.(attentionCount);
  }, [onUpdates, attentionCount]);
  const chosen = items
    .filter(
      (rfq) =>
        rfq.input.status === 'ready' &&
        quotationRouteState(rfq, inquiry.route_segments) === 'current',
    )
    .flatMap((rfq) =>
      rfq.input.quotes.flatMap((quote) => {
        if (quote.valid_until && quote.valid_until < calculationDate) return [];
        const available = quote.lines.filter((line) => {
          const key = quotationLineKey(rfq, quote, line);
          return selected.has(key) && !alreadyImported.has(key);
        });
        return available.length ? [{ rfq, quote, lines: available }] : [];
      }),
    );
  const pendingServices = new Set(
    chosen.flatMap(({ rfq, lines }) =>
      lines.map((line) => quotationServiceKey(rfq.input.route_segment_id, line.label_id)),
    ),
  );
  const replaced = lines.filter(
    (line) =>
      line.quote_source &&
      pendingServices.has(quotationServiceKey(line.route_segment_id, line.label_id)),
  );
  const retained = lines.filter((line) => !replaced.includes(line));
  const added = importedQuotationKeys(retained);
  const labelNames = new Map(
    items.flatMap((rfq) =>
      rfq.input.quotes.flatMap((quote) =>
        quote.lines.map((line) => [line.label_id, line.label_name] as const),
      ),
    ),
  );
  const count = chosen.reduce((sum, value) => sum + value.lines.length, 0);

  const totals = quotationTotals([
    ...retained.flatMap((line) => (line.purchase ? [{ ...line, price: line.purchase }] : [])),
    ...chosen.flatMap((value) => value.lines),
  ]);
  const routePosition = new Map(
    inquiry.route_segments.map((segment, index) => [segment.id, index]),
  );
  const ordered = items
    .filter((rfq) => rfq.input.status === 'ready')
    .sort(
      (a, b) =>
        (routePosition.get(a.input.route_segment_id) ?? Infinity) -
        (routePosition.get(b.input.route_segment_id) ?? Infinity),
    );
  return (
    <section ref={root} className="rfq-workbench">
      <div className="rfq-workbench-intro">
        <p className="hint">{translate('rfq.importHint')}</p>
        <div className="rfq-purchase-toolbar">
          <button type="button" disabled={loading || suggesting} onClick={() => void suggest()}>
            {translate(suggesting ? 'common.loading' : 'rfq.minimumPurchase')}
          </button>
          <details className="rfq-purchase-help">
            <summary>{translate('rfq.minimumPurchaseHow')}</summary>
            <p className="hint">{translate('rfq.minimumPurchaseHint')}</p>
          </details>
        </div>
      </div>
      {!!updates.length && (
        <section className="rfq-quotation-updates" aria-label={translate('rfq.quoteUpdates')}>
          <h3>{translate('rfq.quoteUpdates')}</h3>
          <p className="hint">{translate('rfq.quoteUpdatesHint')}</p>
          {updates.map((update) => (
            <div key={update.line.id} className="rfq-quotation-update">
              <div className="proposal-toolbar">
                <strong>
                  {update.replacement
                    ? labelNames.get(update.line.label_id)
                    : translate('proposal.service')}{' '}
                  · {update.quote?.supplier_name ?? update.rfq.input.title}
                </strong>
                <span>
                  {translate('rfq.revisionChange', {
                    before: update.line.quote_source!.revision,
                    after: update.rfq.revision,
                  })}
                </span>
              </div>
              {update.replacement ? (
                <>
                  <QuotationChangePreview before={update.line} incoming={update.replacement} />
                  <button
                    type="button"
                    disabled={
                      suggesting ||
                      selected.has(
                        `${update.rfq.input.id}:${update.rfq.revision}:${update.line.quote_source!.quote_id}:${update.line.quote_source!.line_id}`,
                      )
                    }
                    onClick={() => {
                      setAutomatic(false);
                      const source = update.replacement!.quote_source!;
                      setSelected((previous) =>
                        selectQuotationAlternatives(
                          previous,
                          items,
                          [
                            `${source.rfq_id}:${source.revision}:${source.quote_id}:${source.line_id}`,
                          ],
                          true,
                        ),
                      );
                    }}
                  >
                    {translate('rfq.previewUpdate')}
                  </button>
                </>
              ) : (
                <p className="hint">{translate('rfq.updateUnavailable')}</p>
              )}
            </div>
          ))}
        </section>
      )}
      {automatic && suggestion && (
        <div className="rfq-automatic-result">
          <p role="status" className="rfq-result-heading">
            {translate('rfq.minimumPurchaseResult', { count: suggestion.selected.length })}
          </p>
          {!!suggestion.gaps.length && (
            <div className="rfq-purchase-gaps">
              <strong>{translate('rfq.purchaseGaps')}</strong>
              <ul>
                {suggestion.gaps.map((gap) => (
                  <li key={`${gap.segment}:${gap.name}`}>
                    {translate('proposal.compareSegment', {
                      number: (routePosition.get(gap.segment) ?? -1) + 1,
                    })}
                    {gap.name && ` · ${gap.name}`}: {translate(`rfq.purchaseGap.${gap.reason}`)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!suggestion.gaps.length && <p>{translate('rfq.purchaseCoverageHint')}</p>}
          <details className="rfq-currency-comparison">
            <summary>
              {translate('rfq.currencyBasis', {
                currency: suggestion.reporting_currency,
                date: calculationDate,
              })}
            </summary>
            <div className="rfq-currency-rates">
              {suggestion.rates
                .filter((rate) => rate.currency !== suggestion.reporting_currency)
                .map((rate) => (
                  <span key={rate.currency}>
                    1 {rate.currency} = {formatFixed(rate.rate_millionths, 6)}{' '}
                    {suggestion.reporting_currency}
                  </span>
                ))}
            </div>
            <div className="proposal-table-scroll">
              <table className="proposal-table">
                <thead>
                  <tr>
                    <th>{translate('proposal.service')}</th>
                    <th>{translate('proposal.supplier')}</th>
                    <th>{translate('proposal.purchaseNet')}</th>
                    <th>
                      {translate('rfq.comparisonAmount', {
                        currency: suggestion.reporting_currency,
                      })}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {suggestion.prices.map((price) => {
                    const rfq = suggestion.items.find(
                      (item) => item.input.id === price.source.rfq_id,
                    );
                    const quote = rfq?.input.quotes.find(
                      (item) => item.id === price.source.quote_id,
                    );
                    const line = quote?.lines.find((item) => item.id === price.source.line_id);
                    const chosen = suggestion.selected.some(
                      (source) =>
                        source.rfq_id === price.source.rfq_id &&
                        source.revision === price.source.revision &&
                        source.quote_id === price.source.quote_id &&
                        source.line_id === price.source.line_id,
                    );
                    return (
                      <tr
                        data-chosen={chosen}
                        key={`${price.source.rfq_id}:${price.source.quote_id}:${price.source.line_id}`}
                      >
                        <td>
                          <span>{line?.label_name}</span>
                          {chosen && (
                            <small className="rfq-chosen-label">
                              {translate('rfq.minimumCost')}
                            </small>
                          )}
                        </td>
                        <td>
                          {quote?.supplier_name}
                          <small>{quote?.title}</small>
                        </td>
                        <td>
                          {formatFixed(price.net_minor, 2)} {price.currency}
                        </td>
                        <td>{formatFixed(price.reporting_net_minor, 2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}

      <div className="rfq-workbench-layout">
        <fieldset className="rfq-workbench-options" disabled={suggesting}>
          {loading && <p role="status">{translate('common.loading')}</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!loading && !error && !ordered.length && (
            <p className="hint">{translate('rfq.noReadyQuotes')}</p>
          )}
          {ordered.map((rfq) => (
            <section key={rfq.input.id} className="rfq-import-request">
              <h3>{rfq.input.title}</h3>
              <p className="hint">{sharedRouteDirection(rfq.route_segment, locale)}</p>
              <QuotationRouteNotice rfq={rfq} inquiry={inquiry} />
              <RfqServiceComparison
                value={rfq}
                selection={{
                  routeUnavailable: quotationRouteState(rfq, inquiry.route_segments) !== 'current',
                  selected,
                  added,
                  calculationDate,
                  onToggle: (keys, checked) => {
                    setAutomatic(false);
                    setSelected((previous) =>
                      selectQuotationAlternatives(previous, items, keys, checked),
                    );
                  },
                }}
              />
            </section>
          ))}
        </fieldset>
        <aside className="rfq-selection-summary" aria-label={translate('rfq.composition')}>
          <h3>{translate('rfq.composition')}</h3>
          <p>{translate('rfq.alreadyCount', { count: lines.length })}</p>
          <div className="rfq-selected-lines">
            {!!lines.length && (
              <ul className="rfq-existing-lines">
                {lines.map((line) => (
                  <li key={line.id} data-replaced={replaced.includes(line)}>
                    <span>
                      {replaced.includes(line) ? translate('rfq.willReplace') : '✓'}{' '}
                      {labelNames.get(line.label_id) ?? translate('proposal.service')}
                    </span>
                    {line.purchase && <small>{line.purchase.currency}</small>}
                  </li>
                ))}
              </ul>
            )}
            {chosen.map(({ rfq, quote, lines: selectedLines }) => (
              <section key={`${rfq.input.id}:${quote.id}`}>
                <h4>{rfq.input.title}</h4>
                <small>
                  {quote.supplier_name} · {quote.title}
                </small>
                <ul>
                  {selectedLines.map((line) => (
                    <li key={line.id}>
                      <span>{line.label_name ?? line.label_id}</span>
                      <button
                        type="button"
                        disabled={suggesting}
                        aria-label={translate('rfq.removeSelection', {
                          service: line.label_name ?? line.label_id,
                        })}
                        onClick={() => {
                          setAutomatic(false);
                          setSelected((old) => {
                            const next = new Set(old);
                            next.delete(quotationLineKey(rfq, quote, line));
                            return next;
                          });
                        }}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!count && <p className="hint">{translate('rfq.chooseHint')}</p>}
          </div>
          <div className="rfq-selection-totals" aria-live="polite">
            <strong>{translate('rfq.purchaseTotal')}</strong>
            {totals.map((total) => (
              <div key={total.currency}>
                <span>{total.currency}</span>
                <strong>{formatFixed(total.total, 2)}</strong>
              </div>
            ))}
            {!!totals.length && <small>{translate('rfq.purchaseTotalHint')}</small>}
          </div>
          <span aria-live="polite">{translate('rfq.selectedCount', { count })}</span>
          {replaced.map((before) => {
            const replacement = chosen
              .flatMap((value) => quotationLines(value.rfq, value.quote, value.lines))
              .find(
                (line) =>
                  line.route_segment_id === before.route_segment_id &&
                  line.label_id === before.label_id,
              );
            return (
              replacement && (
                <section key={before.id}>
                  <strong>{labelNames.get(before.label_id)}</strong>
                  <QuotationChangePreview before={before} incoming={replacement} />
                </section>
              )
            );
          })}
          {!!replaced.length && (
            <p className="hint">{translate('rfq.replaceCount', { count: replaced.length })}</p>
          )}
          <button
            type="button"
            className="primary"
            disabled={!count || loading || suggesting || !!error}
            onClick={() => {
              onAdd(
                chosen.flatMap((value) => quotationLines(value.rfq, value.quote, value.lines)),
                Object.fromEntries(
                  chosen.flatMap((value) =>
                    value.lines.map((line) => [line.label_id, line.label_name ?? '']),
                  ),
                ),
              );
              setSelected(new Set());
              setAutomatic(false);
            }}
          >
            {translate(replaced.length ? 'rfq.applySelection' : 'rfq.addToProposal')}
          </button>
        </aside>
      </div>
    </section>
  );
}
