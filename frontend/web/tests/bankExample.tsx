import { createRoot } from 'react-dom/client';
import { Comparison, long } from './recordForms';
import { BankAccounts } from '../src/features/counterparties/BankAccounts';
import type { BankAccount } from '../src/shared/api/bff';
import type { Session } from '../src/shared/api/session';
import { RecordPage } from '../src/shared/ui/record/RecordPage';

const session: Session = {
  actor: 'bank-example',
  subject: 'bank-example',
  organization_id: 'example',
  display_name: 'Проверка',
  csrf_token: '',
  permissions: ['counterparties.read', 'counterparties.write_bank_accounts'],
};
const owner = '12345678-1234-4234-8234-123456789001';
const items: BankAccount[] = [
  {
    id: '12345678-1234-4234-8234-123456789002',
    counterparty_id: owner,
    name: long ? 'РасчётныйСчёт'.repeat(16) : 'Основной счёт для перевозок',
    number: '40702810000000001234',
    currency: 'RUB',
    bank_name: long ? 'СеверныйБанк'.repeat(16) : 'АО «Северный банк»',
    bic: '044525123',
    swift: null,
    correspondent_account: '30101810000000000123',
    iban: null,
    is_primary: true,
    archived: false,
    revision: 1,
  },
];

let attempts = 0;
window.fetch = async (path, init) => {
  if (path === '/api/v1/counterparties/bank-accounts/list') return Response.json({ items });
  if (path !== '/api/v1/counterparties/bank-accounts/save') throw new Error(String(path));
  document.querySelector('#requests')!.textContent = String(++attempts);
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (attempts === 1)
    return Response.json({ message: 'Тестовая ошибка. Повторите сохранение.' }, { status: 500 });
  const { expected_revision, ...fields } = JSON.parse(String(init?.body));
  const account = { ...fields, revision: expected_revision + 1 };
  const index = items.findIndex((item) => item.id === account.id);
  if (index < 0) items.push(account);
  else items[index] = account;
  return Response.json({ account });
};

createRoot(document.querySelector('main')!).render(
  <Comparison page="bank">
    <RecordPage className="counterparty-page">
      <h2>ООО «Северный порт»</h2>
      <BankAccounts
        counterpartyId={owner}
        session={session}
        archivedOwner={false}
        version={1}
        onError={() => {}}
        onDirty={() => {}}
      />
    </RecordPage>
  </Comparison>,
);
