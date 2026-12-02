-- Имена сторон, меток и номера договоров читаются из справочников по id.
-- Замороженные реквизиты остаются только в снимках печатной формы счёта.
ALTER TABLE service_charges
    DROP COLUMN label_name,
    DROP COLUMN counterparty_name,
    DROP COLUMN contract_number;
ALTER TYPE public.service_charge_v1
    DROP ATTRIBUTE label_name,
    DROP ATTRIBUTE counterparty_name,
    DROP ATTRIBUTE contract_number;

ALTER TABLE invoices
    DROP COLUMN own_company_name,
    DROP COLUMN counterparty_name,
    DROP COLUMN contract_number;
ALTER TYPE public.invoice_v1
    DROP ATTRIBUTE own_company_name,
    DROP ATTRIBUTE counterparty_name,
    DROP ATTRIBUTE contract_number;

ALTER TABLE payments
    DROP COLUMN own_company_name,
    DROP COLUMN counterparty_name;
ALTER TYPE public.payment_v1
    DROP ATTRIBUTE own_company_name,
    DROP ATTRIBUTE counterparty_name;

-- Сохранённые печатные формы: номер договора переезжает из счёта в саму форму,
-- а из документов уходят поля, которых больше нет в API.
UPDATE invoice_print_snapshots
SET snapshot = snapshot
    || jsonb_build_object(
        'contract_number', snapshot -> 'invoice' -> 'contract_number',
        'invoice', (snapshot -> 'invoice') - 'own_company_name' - 'counterparty_name'
            - 'contract_number',
        'charges', COALESCE((
            SELECT jsonb_agg(charge - 'counterparty_name' - 'contract_number' ORDER BY position)
            FROM jsonb_array_elements(snapshot -> 'charges') WITH ORDINALITY AS item(charge, position)
        ), '[]'::JSONB));

-- Ключ идемпотентности переноса сравнивает документ целиком: приводим его к новому формату.
UPDATE service_charge_imports
SET document = jsonb_set(document, '{items}', (
    SELECT jsonb_agg(item -> 'charge' ORDER BY position)
    FROM jsonb_array_elements(document -> 'items') WITH ORDINALITY AS entry(item, position)));
