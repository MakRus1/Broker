import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Comparison, long } from './recordForms';
import type { Session } from '../src/shared/api/session';
import { PaymentsPage } from '../src/features/finance/payments/PaymentsPage';

const query = new URLSearchParams(location.search);
const kind = query.has('out') ? 'disbursement' : 'receipt';
const base = kind === 'receipt' ? '/receipts/' : '/disbursements/';
const session: Session = {
  actor: 'payment-example',
  subject: 'payment-example',
  organization_id: 'demo',
  display_name: 'Проверка',
  csrf_token: '',
  permissions: ['finance.read_payments', 'counterparties.read'],
};
if (!query.has('readonly')) session.permissions.push('finance.write_payments');

const id = (n: number) => '12345678-1234-4234-8234-12345678900' + n;
const parties = [1, 2].map((n) => ({
  id: id(n),
  name: long ? n + ' Перевозка'.repeat(14) : n === 1 ? 'ООО «Северный порт»' : 'ООО «ТрансЛиния»',
}));
const invoices = [3, 4, 5].map((n) => ({
  invoice: {
    id: id(n),
    number: long ? n + 'Контейнер'.repeat(9) : 'СЧ-120' + n,
    invoice_date: '2026-12-01',
    total_minor: 90000,
    currency: 'RUB',
  },
  outstanding_minor: 90000,
}));
const initial = {
  id: id(6),
  kind,
  number: long ? 'ПЛ-' + '123456789'.repeat(10) : 'ПЛ-204',
  payment_date: '2026-12-02',
  own_company_id: id(1),
  counterparty_id: id(2),
  own_bank_account_id: null,
  counterparty_bank_account_id: null,
  purpose: long ? 'Оплата международной перевозки '.repeat(8) : 'Оплата перевозки по договору № 42',
  note: long ? 'Контейнер'.repeat(20) : 'Частичная оплата двух счетов',
  archived: false,
  currency: 'RUB',
  amount_minor: 100000,
  revision: 1,
};
let payment = initial;
let allocations = [3, 4].map((n) => ({ invoice_id: id(n), amount_minor: 25000 }));
let attempts = 0;
function details() {
  const allocated = allocations.reduce((sum, item) => sum + item.amount_minor, 0);
  return {
    payment,
    allocations,
    allocated_minor: allocated,
    unallocated_minor: payment.amount_minor - allocated,
    labels: parties.map(({ id, name }) => ({ id, label: name })),
  };
}

// Страница Vite из tests не отправляет запросов в рабочий API.
window.fetch = async (path, options) => {
  const body = JSON.parse(String(options?.body ?? '{}'));
  switch (path) {
    case '/api/v1/payments/get':
      return Response.json(details());
    case '/api/v1/payments/invoice-balance':
      return Response.json(invoices.find((item) => item.invoice.id === body.id));
    case '/api/v1/payments/invoice-candidates':
      return Response.json({
        items: invoices.filter((item) => item.invoice.number.includes(body.query ?? '')),
      });
    case '/api/v1/counterparties/get':
      return Response.json({ counterparty: parties.find((item) => item.id === body.id) });
    case '/api/v1/counterparties/list':
      return Response.json({ items: parties });
    case '/api/v1/payments/save':
      document.querySelector('#requests')!.textContent = String(++attempts);
      await new Promise((resolve) => setTimeout(resolve, 1200));
      if (attempts === 1) {
        return Response.json({ message: 'Повторите сохранение' }, { status: 503 });
      }
      allocations = body.allocations;
      payment = { ...body, revision: body.expected_revision + 1 };
      return Response.json(details());
    default:
      return Response.json({ items: [] });
  }
};

function Example() {
  const [route, setRoute] = useState(base + (query.has('new') ? 'new' : initial.id));
  const [active, setActive] = useState(true);
  return (
    <Comparison page="payment">
      <button onClick={() => setActive(!active)}>Сменить вкладку</button>
      <nav>
        <a href="?">Поступление</a>
        <a href="?out">Выплата</a>
        <a href="?new">Создание</a>
        <a href="?readonly">Только чтение</a>
      </nav>
      <div hidden={!active}>
        <PaymentsPage
          route={route}
          active={active}
          session={session}
          onTitle={() => {}}
          onCancel={() => setRoute(base + initial.id)}
          onSaved={(item) => setRoute(base + item.id)}
        />
      </div>
    </Comparison>
  );
}

createRoot(document.querySelector('main')!).render(<Example />);
