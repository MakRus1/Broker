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
    let positions = quote && byQuote.get(quote);
    if (quote && !positions) {
      positions = firstById(quote.lines, (position) => position.id);
      byQuote.set(quote, positions);
    }
    const current = positions?.get(source.line_id);
    const available =
      request.ready && quote && current && (!quote.valid_until || quote.valid_until >= date);
    return [
      {
        line,
        rfq,
        quote,
        replacement: available ? quotationLines(rfq, quote, [current])[0] : undefined,
      },
    ];
  });
}
