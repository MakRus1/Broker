export function invoiceNumberForFilename(number: string, limit: 70 | 100): string {
  const cleaned = number.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  if (cleaned.length <= limit) return cleaned;

  // Если на последней позиции начинается суррогатная пара, исключаем её целиком.
  const last = cleaned.codePointAt(limit - 1);
  return cleaned.slice(0, last !== undefined && last > 0xffff ? limit - 1 : limit);
}
