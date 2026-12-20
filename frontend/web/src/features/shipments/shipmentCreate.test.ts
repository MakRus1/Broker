import { afterEach, expect, it, vi } from 'vitest';
import { Commands } from '../../shared/api/commands';
import { validateRequest } from '../../shared/api/requestValidation';
import type { Session } from '../../shared/api/session';
import { draftOf } from './shipmentDraft';
import { prepareShipmentCreate } from './ShipmentWorkspace';

const session: Session = {
  actor: 'actor',
  subject: 'user',
  organization_id: 'org',
  display_name: 'Логист',
  csrf_token: 'csrf',
  permissions: [],
};

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const commands = new Commands();
  const fetch = vi.fn().mockImplementation(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const candidates: object[] = [];
  const checked: object[] = [];
  const draft = {
    ...draftOf(),
    revision: 7,
    customer_id: '11111111-1111-4111-8111-111111111111',
    status: 'new',
  };
  function prepare(value = draft) {
    return prepareShipmentCreate(commands, session, value, false, (path, candidate) => {
      candidates.push(candidate);
      const result = validateRequest(path, candidate);
      if (!result.ok) {
        expect(result.issues.map((issue) => issue.field)).toEqual(['customer_id']);
        return undefined;
      }
      checked.push(result.body);
      return result.body;
    });
  }
  return { prepare, draft, fetch, candidates, checked };
}

it('проверяет и отправляет одно тело с автоматически созданным ключом', async () => {
  const { prepare, fetch, checked } = setup();
  await prepare()?.();
  expect(checked[0]).toMatchObject({ idempotency_key: expect.stringMatching(/.+/) });
  expect(checked[0]).not.toHaveProperty('revision');
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/shipments/create',
    expect.objectContaining({ body: JSON.stringify(checked[0]) }),
  );
});

it('не отправляет и не запоминает команду с ошибкой поля', () => {
  const { prepare, draft, fetch, candidates } = setup();
  const invalid = { ...draft, customer_id: '' };
  expect(prepare(invalid)).toBeUndefined();
  expect(prepare(invalid)).toBeUndefined();
  expect(candidates[1]).not.toEqual(candidates[0]);
  expect(fetch).not.toHaveBeenCalled();
});

it('повторяет исходную поставку после сбоя сети и 5xx, отделяя правки и новые отправки', async () => {
  const { prepare, draft, fetch, checked } = setup();
  fetch
    .mockRejectedValueOnce(new TypeError('Сеть'))
    .mockResolvedValueOnce(new Response('{}', { status: 503 }));
  await expect(prepare()?.()).rejects.toThrow();
  await expect(prepare()?.()).rejects.toMatchObject({ status: 503 });
  await prepare({ ...draft, reference: 'B' })?.();
  await prepare()?.();
  fetch.mockResolvedValueOnce(new Response('{}', { status: 409 }));
  await expect(prepare()?.()).rejects.toMatchObject({ status: 409 });
  await prepare()?.();
  const bodies = fetch.mock.calls.map(([, init]) => init.body);
  expect(bodies).toEqual(checked.map((body) => JSON.stringify(body)));
  expect(bodies).toHaveLength(6);
  expect(bodies[1]).toBe(bodies[0]);
  expect(bodies[3]).toBe(bodies[0]);
  expect(new Set(bodies.map((body) => JSON.parse(body).idempotency_key)).size).toBe(4);
});
