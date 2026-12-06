---
name: add-field
description: Добавить новое поле в сущность Broker и довести его до интерфейса — от колонки в базе через API сервиса и BFF до формы, реестра и истории. Используй, когда просят добавить поле, реквизит или атрибут поставке, перевозке, запросу, контрагенту, договору, счёту и т. п.
---

# Добавить поле от базы до экрана

Цепочка на примере поля поставки `cargo_description` — все места, где оно встречается:
`grep -rln cargo_description services frontend`. Для своего поля найди похожее существующее
поле той же сущности и пройди по тем же файлам.

## 0. Решить до кода

- **Владелец.** В каком сервисе живёт сущность (`docs/glossary.md`, `services/<service>/AGENTS.md`).
  Для участка маршрута в Logistics решай отдельно: это план (у поставки, `route_segments`)
  или исполнение (у перевозки, `route_segment_executions`).
- **Обязательность и формат.** Длина, тип, формат даты, допустимые значения.
- **Где видно:** карточка, форма, реестр (колонка, фильтр, сортировка), история, печать, BFF-агрегаты.
- Если хоть что-то неясно в бизнес-смысле — спроси человека до миграции.

## 1. Хранение — скилл `db-migration`

- Миграция `V<NNNN>__add_<field>.sql`: колонка `NULL` или с `DEFAULT`.
- Если строка читается составным типом (`ROW(...)::public.<name>_v1`), создай `<name>_v2`,
  обнови проекции запросов, структуру в `src/models/pg/` и `postgres_name`.
- `postgresql/queries/`: добавь поле в `create_*`, `update_*`, `get_*`, `list_*`.

## 2. Сервис

| Что | Где (пример Logistics) |
| --- | --- |
| Модель хранения | `src/models/pg/shipment_raw.hpp`, `shipment_data.hpp` |
| Нормализация и проверка ввода | `src/domain/shipment_card.cpp` (`platform::TrimToOptional`, лимиты) |
| Преобразование строки БД ↔ API | `src/converters/shipments.hpp` |
| История изменений | `src/domain/audit.hpp` — описание полей для `platform::audit::Diff` |
| Колонка, фильтр, сортировка реестра | `src/registry/shipment_query.hpp` |
| Контракт | `docs/components/schemas/models.yaml` — дальше скилл `api-contract-change` |

`std::optional` — только `.has_value()`, `.value()`, `.value_or()`.

## 3. BFF

- Если схема BFF — `$ref` на схему сервиса, поле появится само после `make gen`. Так подключены
  почти все схемы Logistics; схемы Sales, Finance, Counterparties, Contracts — пока копии.
- Если копия (`services/web_bff/docs/components/schemas/<service>/models.yaml`) — добавь поле
  туда и в конвертер `services/web_bff/src/converters/<service>.hpp`. То же для `admin_bff`,
  если сущность есть в админке.
- `make gen SERVICE=web_bff`.

## 4. Фронтенд (`frontend/web`)

- `pnpm gen` — поле появится в `bff.ts` и zod-схемах; `pnpm build` покажет места, требующие правки.
- Черновик и форма: `features/<раздел>/…Draft.ts`, `…Workspace.tsx` / `…Panel.tsx`; поле формы
  с `name`, равным пути в запросе, чтобы ошибки проверки встали на него.
- Подпись: ключ в `frontend/shared/i18n/ru.json` и `en.json` (оба каталога).
- Реестр: подпись колонки в `features/registry/registryLabels.ts` (`registryField.<field>`).
- История: подпись поля в `features/<раздел>/…History.ts` (`shipmentHistory.ts`, `salesHistory.ts`,
  `contractHistory.ts`). **Рядом лежит тест, который сверяет число подписей с числом полей,
  которые отдаёт сервер** (`expect(Object.keys(shipmentHistoryFields)).toHaveLength(14 + 3 + 2 + 33)`).
  Добавил поле в `src/domain/audit.hpp` — добавь подпись и увеличь число в тесте с пояснением.

## 5. Тесты

- Сервис: `services/<service>/tests/test_*.py` — сохранение, чтение, пустое значение,
  превышение лимита, история, фильтр реестра (если есть).
- BFF: тест проксирования, если поле преобразуется (`services/web_bff/tests/test_proxy.py`).
- Фронт: тест рядом с формой, если есть логика черновика.

## 6. Проверить и описать

```sh
make check-gen-all check-format
make test-debug SERVICE=<service>
make test-debug SERVICE=web_bff
cd frontend/web && pnpm test && pnpm build && pnpm check-format
```

В PR перечисли слои, через которые прошло поле, и что старые записи получают `NULL`/default.
Обнови документацию сущности в `docs/`, если она перечисляет поля.
