import type {
  LogisticsShipmentRouteSegment,
  ProposalLine,
  Rfq,
  RfqQuote,
  RfqQuoteLine,
} from '../../../shared/api/bff';
import { quotationRouteState } from './quotationRoute';
import { quotationLines } from './quotationImport';

function firstById<T>(items: T[], getId: (item: T) => string) {
  const index = new Map<string, T>();
  for (const item of items) {
    const id = getId(item);
    if (!index.has(id)) index.set(id, item);
  }
  return index;
}

export function quotationUpdates(
  lines: ProposalLine[],
  items: Rfq[],
  date: string,
  segments?: LogisticsShipmentRouteSegment[],
) {
  let requests: Map<string, Rfq> | undefined;
  const byRequest = new Map<Rfq, { ready: boolean; quotes: Map<string, RfqQuote> }>();
  const byQuote = new Map<RfqQuote, Map<string, RfqQuoteLine>>();

  return lines.flatMap((line) => {
    const source = line.quote_source;
    if (!source) return [];
    requests ??= firstById(items, (rfq) => rfq.input.id);
    const rfq = requests.get(source.rfq_id);
    if (!rfq || rfq.revision <= source.revision) return [];

    let request = byRequest.get(rfq);
    if (!request) {
      request = {
        ready:
          rfq.input.status === 'ready' &&
          (!segments || quotationRouteState(rfq, segments) === 'current'),
        quotes: firstById(rfq.input.quotes, (quote) => quote.id),
      };
      byRequest.set(rfq, request);
    }
    const quote = request.quotes.get(source.quote_id);
    let current: RfqQuoteLine | undefined;
    if (request.ready && quote && (!quote.valid_until || quote.valid_until >= date)) {
      let positions = byQuote.get(quote);
      if (!positions) {
        positions = firstById(quote.lines, (position) => position.id);
        byQuote.set(quote, positions);
      }
      current = positions.get(source.line_id);
    }
    return [
      {
        line,
        rfq,
        quote,
        replacement: quote && current ? quotationLines(rfq, quote, [current])[0] : undefined,
      },
    ];
  });
}
