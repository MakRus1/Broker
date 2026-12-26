import { expect, it } from 'vitest';
import { draftStorageKey, parseDraft } from './useDraftRecovery';

it('отбрасывает повреждённое время сохранения даже при близком текущем времени', () => {
  for (const savedAt of [1.5, -1, Number.MAX_SAFE_INTEGER + 1]) {
    const draft = { version: 1, revision: 3, savedAt, value: { text: 'Черновик' } };
    expect(parseDraft(JSON.stringify(draft), savedAt)).toBeNull();
  }
});

it('сохраняет допустимые данные и проверяет границы срока действия', () => {
  const lifetime = 7 * 24 * 60 * 60 * 1000;
  const draft = { version: 1, revision: 3, savedAt: 0, value: { text: 'Черновик' } };
  const raw = JSON.stringify(draft);
  expect(parseDraft(raw, 0)).toEqual(draft);
  expect(parseDraft(raw, lifetime - 1)).toEqual(draft);
  expect(parseDraft(raw, lifetime)).toBeNull();
  expect(parseDraft(raw, -1)).toBeNull();
  expect(parseDraft(JSON.stringify({ ...draft, revision: -1 }), 0)).toBeNull();
  expect(parseDraft(JSON.stringify({ ...draft, value: [] }), 0)).toBeNull();
});

it('сохраняет прежний формат ключа хранения', () => {
  expect(draftStorageKey({ actor: 'a', organization_id: 'b' }, 'form', '1')).toBe(
    'broker:draft:v1:a:b:form:1',
  );
});
