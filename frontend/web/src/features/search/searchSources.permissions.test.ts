import { describe, expect, it } from 'vitest';
import type { Session } from '../../shared/api/session';
import { permittedSources, searchSources } from './searchSources';

describe('permittedSources', () => {
  it('reads each absent permission at most once', () => {
    const permissions = Array.from({ length: 1000 }, () => 'absent.permission');
    let reads = 0;
    const counted = new Proxy(permissions, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property)) reads += 1;
        return Reflect.get(target, property, receiver);
      },
    });
    const session = { permissions: counted } as unknown as Session;

    expect(permittedSources(session)).toEqual([]);
    expect(reads).toBeLessThanOrEqual(permissions.length);
  });

  it('preserves source order with repeated permissions and reflects changes between calls', () => {
    const permissions = [searchSources[4].permission, searchSources[0].permission];
    permissions.push(permissions[0]);
    const session = { permissions } as Session;

    expect(permittedSources(session)).toEqual([
      searchSources[0],
      searchSources[4],
      searchSources[5],
    ]);
    permissions.splice(0, permissions.length);
    expect(permittedSources(session)).toEqual([]);
    permissions.push(searchSources[1].permission);
    expect(permittedSources(session)).toEqual([searchSources[1]]);
  });
});
