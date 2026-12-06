# Contracts: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты —
[docs/architecture/contracts-components.md](../../docs/architecture/contracts-components.md).

## Владеет данными

База `contracts`: договоры, настройки нумерации, история.

## Не владеет

`counterparties` — стороны и их банковские счета; `organizations` — доступ и администраторы.

## Кто вызывает

`web_bff`, `admin_bff` (нумерация), `finance` (договор в счёте).

## Правила изменения

- Сохранение: `domain::NormalizeAndValidateContract` → `converters::Convert` →
  `ValidateContractParties` (до транзакции) → `SaveContract`. Номер, договор и история
  фиксируются одной транзакцией, конфликт редакций — при записи.
- `ContractsComponent` не фильтрует и не пагинирует; `ContractRegistry` не проверяет стороны
  и не меняет договоры.
- Административные ручки явно вызывают `RequireAdministrator` до чтения и изменения настроек.
- Права: `contracts.read`, `contracts.write`.

## Где что лежит

`src/components/` — `contracts`, `contract_registry`, `numbering`; SQL — `src/storage/`;
API — `docs/api/contracts.yaml`, `contract_numbering.yaml`, `registry_contracts.yaml`.

## Тесты

`make test-debug SERVICE=contracts`; `tests/test_contracts.py`, `test_numbering.py`.
