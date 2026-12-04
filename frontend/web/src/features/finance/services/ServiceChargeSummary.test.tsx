import type { ServiceCharge } from '../../../shared/api/bff';
import { isoDate } from '../../../shared/dates/calendar';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { translate } from '../../../../../shared/i18n/catalog';
import { ServiceChargeSummary } from './ServiceChargeSummary';

vi.mock('../../localization/Localization', () => ({
  useLocalization: () => ({
    locale: 'en',
    translate: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
      translate('en', key, values),
  }),
}));
const session = {
  actor: 'author',
  subject: 'author',
  organization_id: 'org',
  display_name: 'author',
  csrf_token: '',
  permissions: [],
};
const charge: ServiceCharge = {
  id: 'charge',
  shipment_id: 'shipment',
  transportation_id: null,
  label_id: 'label',
  label_name: 'Freight',
  direction: 'income',
  unit: 'transportation',
  counterparty_id: 'customer',
  contract_id: 'contract',
  quantity_milli: 1000,
  price_minor: 10000,
  price_mode: 'net',
  currency: 'USD',
  service_date: isoDate('2026-11-03'),
  invoice_currency: 'RUB',
  invoice_rate: { date: isoDate('2026-11-03'), rate_millionths: 90000000, source: 'manual' },
  invoice_net_minor: 900000,
  invoice_vat_minor: 180000,
  invoice_total_minor: 1080000,
  vat_mode: 'rate',
  vat_rate_basis_points: 2000,
  net_minor: 10000,
  vat_minor: 2000,
  total_minor: 12000,
  note: null,
  archived: false,
  revision: 1,
};
it('shows stored service and invoice amounts separately without recalculation', () => {
  const html = renderToStaticMarkup(<ServiceChargeSummary charge={charge} session={session} />);
  expect(html).toContain('120,00');
  expect(html).toMatch(/10\s800,00/);
  expect(html).toContain('USD');
  expect(html).toContain('RUB');
  expect(html).toContain('90,000000');
  expect(html).not.toContain('<input');
  expect(html).not.toContain('<form');
});
it('links the exact invoice and distinguishes exempt VAT from a zero rate', () => {
  const html = renderToStaticMarkup(
    <ServiceChargeSummary
      session={session}
      charge={{ ...charge, vat_mode: 'exempt', vat_rate_basis_points: null }}
      invoice={{
        invoice_id: 'invoice',
        number: 'INV-1',
        invoice_date: isoDate('2026-11-03'),
        direction: 'outgoing',
        service_charge_id: 'charge',
        read_only: true,
      }}
    />,
  );
  expect(html).toContain('#/outgoing-invoices/invoice');
  expect(html).toContain('INV-1');
  expect(html).toContain('03.11.2026');
  expect(html).toContain('VAT exempt');
  expect(html).toContain('#/contracts/contract');
});
