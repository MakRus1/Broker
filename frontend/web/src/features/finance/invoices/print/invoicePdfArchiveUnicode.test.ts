import { expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { api, type Invoice } from '../../../../shared/api/bff';
import type { Session } from '../../../../shared/api/session';
import { buildInvoiceArchive, invoiceArchiveFilename } from './invoicePdfArchive';

vi.mock('../../../../shared/api/bff', () => ({ api: vi.fn() }));
vi.mock('../../../../shared/localization/interfaceText', () => ({
  interfaceText: (key: string) => (key === 'print.invoicePrefix' ? 'Документ' : 'Ошибка'),
}));

const first = {
  id: '11111111-1111-4111-8111-111111111111',
  number: `${'А'.repeat(69)}🚢`,
  invoice_date: '2026-11-01',
  direction: 'outgoing',
  revision: 3,
} as Invoice;

it('исключает пересекающий границу символ и сохраняет полностью помещающийся', () => {
  expect(invoiceArchiveFilename(first)).toBe(
    `Документ_${'А'.repeat(69)}_2026-11-01_${first.id}.pdf`,
  );
  expect(invoiceArchiveFilename({ ...first, number: `${'А'.repeat(68)}🚢Б` })).toBe(
    `Документ_${'А'.repeat(68)}🚢_2026-11-01_${first.id}.pdf`,
  );
  expect(invoiceArchiveFilename({ ...first, number: 'А/Б:В*Г?Д"Е<Ж>З|И\\К\u0001' })).toBe(
    `Документ_А_Б_В_Г_Д_Е_Ж_З_И_К__2026-11-01_${first.id}.pdf`,
  );
});

it('сохраняет в архиве два файла с одинаковым номером и разными идентификаторами', async () => {
  const second = { ...first, id: '22222222-2222-4222-8222-222222222222' };
  vi.mocked(api).mockImplementation(
    async (_path, _session, body) =>
      ({
        invoice: [first, second].find((invoice) => invoice.id === (body as { id: string }).id),
      }) as never,
  );
  const result = await buildInvoiceArchive(
    [first, second],
    {} as Session,
    new AbortController().signal,
    () => {},
    async () => new Uint8Array([37, 80, 68, 70]),
  );
  expect(result.ready).toBe(2);
  expect(result.failures).toEqual([]);
  expect(result.blob).toBeDefined();
  const files = unzipSync(new Uint8Array(await result.blob!.arrayBuffer()));
  expect(Object.keys(files)).toEqual([
    `Документ_${'А'.repeat(69)}_2026-11-01_${first.id}.pdf`,
    `Документ_${'А'.repeat(69)}_2026-11-01_${second.id}.pdf`,
  ]);
  expect(Object.keys(files).every((name) => !name.includes('�'))).toBe(true);
});
