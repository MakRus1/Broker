export function parseFixed(text: string, digits: number, maximum: number): number | undefined {
  const pattern =
    digits === 0 ? /^([0-9]+)$/ : new RegExp(`^([0-9]+)(?:[.,]([0-9]{1,${digits}}))?$`);
  const match = pattern.exec(text.trim());
  if (!match) return undefined;
  const value =
    BigInt(match[1]) * 10n ** BigInt(digits) + BigInt((match[2] ?? '').padEnd(digits, '0'));
  return value <= BigInt(maximum) ? Number(value) : undefined;
}
export function formatFixed(value: number | bigint | string, digits: number): string {
  const amount = BigInt(value);
  const sign = amount < 0n ? '−' : '';
  const absolute = amount < 0n ? -amount : amount;
  const scale = 10n ** BigInt(digits);
  const whole = `${sign}${(absolute / scale).toLocaleString('ru-RU')}`;
  if (digits === 0) return whole;
  return `${whole},${String(absolute % scale).padStart(digits, '0')}`;
}
export function inputFixed(value: number, digits: number): string {
  const amount = BigInt(value);
  const sign = amount < 0n ? '-' : '';
  const absolute = amount < 0n ? -amount : amount;
  const scale = 10n ** BigInt(digits);
  const whole = `${sign}${absolute / scale}`;
  if (digits === 0) return whole;
  return `${whole},${String(absolute % scale).padStart(digits, '0')}`;
}
