import { describe, expect, it, vi } from 'vitest';
import type { InvoicePrintData } from '../../../../shared/api/bff';
import { interfaceText } from '../../../../shared/localization/interfaceText';
import { invoicePdfFilename } from './downloadInvoicePdf';

vi.mock('../../../../shared/localization/interfaceText', () => ({
  interfaceLocale: () => 'ru',
  interfaceText: vi.fn((key: string) => (key === 'print.invoicePrefix' ? 'Документ' : 'Ошибка')),
}));

function filename(number: string) {
  return invoicePdfFilename({
    invoice: { number, invoice_date: '2026-11-03' } as InvoicePrintData['invoice'],
  });
}

describe('invoicePdfFilename', () => {
  it('использует локализованный префикс для имени файла', () => {
    vi.mocked(interfaceText).mockClear();
    expect(filename('А-1')).toBe('Документ_А-1_2026-11-03.pdf');
    expect(interfaceText).toHaveBeenCalledWith('print.invoicePrefix');
  });

  it('удаляет парный символ, пересекающий границу', () => {
    expect(filename(`${'А'.repeat(99)}😀Б`)).toBe(`Документ_${'А'.repeat(99)}_2026-11-03.pdf`);
  });

  it('сохраняет парный символ, точно помещающийся на границе', () => {
    expect(filename(`${'А'.repeat(98)}😀Б`)).toBe(`Документ_${'А'.repeat(98)}😀_2026-11-03.pdf`);
  });

  it('очищает запрещённые символы обычного номера', () => {
    expect(filename('А/Б:В*Г?Д"Е<Ж>З|И\\К\u0001')).toBe(
      'Документ_А_Б_В_Г_Д_Е_Ж_З_И_К__2026-11-03.pdf',
    );
  });

  it('очищает и ограничивает длинный номер', () => {
    expect(filename(`${'А'.repeat(99)}/Б`)).toBe(`Документ_${'А'.repeat(99)}__2026-11-03.pdf`);
  });
});
