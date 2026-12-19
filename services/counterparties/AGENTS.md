# Counterparties: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты —
[docs/architecture/counterparties-components.md](../../docs/architecture/counterparties-components.md),
реестр — `docs/counterparty-registry.md`, счета своей компании — `docs/company-bank-accounts.md`.

## Владеет данными

База `counterparties`: карточки контрагентов, банковские счета, история.

## Не владеет

`organizations` — проверка логиста и доступ. Внешний сервис DaData — реквизиты по ИНН.

## Кто вызывает

`web_bff`, `logistics`, `sales`, `finance`, `contracts` — проверка сторон и пакетное чтение по ID.

## Правила изменения

- Правила карточки и счёта — свободные функции в `src/domain/counterparty` и `src/domain/bank_account`.
- Проверка логиста — во view до транзакции; итоговая карточка проверяется под блокировкой записи.
- Изменения счетов сериализуются блокировкой владельца; повтор создания с тем же UUID идемпотентен.
- `DaData` обрабатывает только ожидаемые ошибки HTTP и JSON: отмену и ошибки настройки не
  выдаёт за недоступность реестра. Общего `catch (std::exception)` нет.
- Права: `counterparties.read`, `counterparties.write`, `counterparties.read_bank_accounts`,
  `counterparties.write_bank_accounts`.

## Где что лежит

`src/components/` — `counterparties`, `counterparty_registry`, `bank_accounts`, `dadata`;
`src/registry/` — поля и SQL реестра; API — `docs/api/`.
Пакетное чтение по ID — `src/storage/counterparties.cpp`.

## Тесты

`make test-debug SERVICE=counterparties`; `tests/test_counterparties.py`, `test_bank_accounts.py`,
`test_registry*.py`.
