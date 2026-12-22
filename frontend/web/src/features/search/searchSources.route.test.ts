import { describe, expect, it } from 'vitest';
import { searchSources, sourceForRoute, type SearchSource } from './searchSources';

const recordId = 'aBcD0123-4567-89ab-cdef-0123456789ab';
const shipmentRoute = `/ShIpMeNtS/${recordId}`;
const shipments = searchSources[0];

function checkUnmatchedRoute(sources: SearchSource[]) {
  const originalRegExp = globalThis.RegExp;
  let constructions = 0;
  globalThis.RegExp = new Proxy(originalRegExp, {
    construct(target, args, newTarget) {
      constructions += 1;
      return Reflect.construct(target, args, newTarget);
    },
    apply(target, thisArg, args) {
      constructions += 1;
      return Reflect.apply(target, thisArg, args);
    },
  });

  try {
    const source = sourceForRoute(`/unknown/${recordId}`, sources);
    return { source, constructions };
  } finally {
    globalThis.RegExp = originalRegExp;
  }
}

describe('sourceForRoute', () => {
  it('does not construct more regular expressions for a longer list without a match', () => {
    const sources = Array.from({ length: 1000 }, (_, index) => ({
      ...shipments,
      id: `source-${index}`,
    }));
    const short = checkUnmatchedRoute(sources.slice(0, 1));
    const long = checkUnmatchedRoute(sources);

    expect(short.source).toBeUndefined();
    expect(long.source).toBeUndefined();
    expect(long.constructions).toBe(short.constructions);
  });

  it('uses the first matching permitted source in the current list order', () => {
    const first = { ...shipments, id: 'SHIPMENTS' };
    const sources = [first, shipments];

    expect(sourceForRoute(shipmentRoute, sources)).toBe(first);
    sources.reverse();
    expect(sourceForRoute(shipmentRoute, sources)).toBe(shipments);
    sources.splice(0, sources.length, searchSources[1]);
    expect(sourceForRoute(shipmentRoute, sources)).toBeUndefined();
  });

  it.each(['', '/eDiT', '/rOuTe'])('accepts the route ending %j', (ending) => {
    expect(sourceForRoute(`${shipmentRoute}${ending}`, [shipments])).toBe(shipments);
  });

  it('accepts any 36 characters from the hexadecimal and hyphen character class', () => {
    expect(sourceForRoute(`/shipments/${'f-'.repeat(18)}`, [shipments])).toBe(shipments);
  });

  it.each(['/', '/view', '/editor', '/edit/route', '/route/', '?tab=edit', '#route'])(
    'rejects the route ending %j',
    (ending) => {
      expect(sourceForRoute(`${shipmentRoute}${ending}`, [shipments])).toBeUndefined();
    },
  );

  it.each([recordId.slice(1), `${recordId}a`, `g${recordId.slice(1)}`])(
    'rejects the record identifier %j',
    (id) => {
      expect(sourceForRoute(`/shipments/${id}`, [shipments])).toBeUndefined();
    },
  );
});
