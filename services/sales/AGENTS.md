# Sales: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты и границы транзакций —
[docs/architecture/sales-components.md](../../docs/architecture/sales-components.md), особенности
контактов и фильтров — [README.md](README.md), RFQ — [src/components/rfq.md](src/components/rfq.md).

## Владеет данными

База `sales`: карточки клиентов (`sales_cards`), контакты (`sales_contacts`), входящие запросы
(`sales_inquiries`), RFQ с котировками (`sales_rfqs`), предложения (`sales_proposals`), настройки,
история (`change_log` и `sales_*_history`), outbox.

## Не владеет

- `counterparties` — клиент и поставщики; `organizations` — ответственные и логист;
- `transport_locations` — пункты маршрута запроса;
- `finance` — метки, курсы и перенос услуг (`service_charges/apply_import`);
- `logistics` — создание поставки (`/api/internal/v1/shipments/ensure-created`);
- `notifications` — события RFQ и ошибки создания поставки через outbox.

## Кто вызывает

`web_bff` (вся работа менеджера) и `admin_bff` (настройки продаж).

## Правила изменения

- **Расчёт предложения — чистая функция** (`proposal_calculation`, `rfq_rules`): без БД, сети и DI.
  Подготовка данных — `ProposalsComponent::PrepareProposalCalculation` до транзакции записи.
- **Предложение берёт котировку только из текущей редакции RFQ**, иначе 409 `rfq_changed`;
  цена, поставщик, участок и срок копируются в предложение. Согласованное предложение не меняется.
- **Создание поставки — команда через outbox.** `InquiriesComponent` под блокировкой
  перепроверяет запрос и согласование, пишет команду и outbox вместе; `ShipmentDispatcher`
  доставляет её в Logistics и переносит услуги в Finance после коммита. Повтор возвращает
  текущее состояние операции.
- **UUID контакта — ключ идемпотентности**; изменённый запрос с тем же UUID — конфликт.
- **Права:** `sales.read`, `sales.write`, составное `sales.create_shipment`.

## Где что лежит

| Задача | Где |
| --- | --- |
| Сценарии | `src/components/` — `cards`, `contacts`, `inquiries`, `rfq`, `proposals`, `shipment_dispatcher`, `settings` |
| Чистые правила | `src/components/proposal_calculation`, `rfq_rules`, `shipment_route`; `src/domain/` |
| Реестры карточек и запросов | `src/components/sales_registry`, `src/registry/fields.hpp` |
| API | `docs/api/sales.yaml` |

## Тесты

`make test-debug SERVICE=sales`. Функциональные — `tests/test_sales.py`, `test_rfqs.py`,
`test_proposals.py`; unit — `tests/unit/`.
