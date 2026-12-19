# Фронтенд: правила для агентов

Общие правила — корневой [AGENTS.md](../AGENTS.md). Структура и контракт с BFF —
[README.md](README.md), интерфейс — `docs/web-ui.md`, `docs/interface-style-guide.md`,
переводы — `docs/localization.md`.

## Приложения

| Каталог | Что это | API |
| --- | --- | --- |
| `web/` | Пользовательское приложение | `services/web_bff` |
| `admin/` | Админка | `services/admin_bff` |
| `shared/` | Код, действительно общий для обоих: генератор типов, переводы, валюты, тема | — |

Внутри приложения: `app/` — запуск, маршрутизация, рабочие вкладки; `features/<раздел>/` —
компоненты, модели, запросы и тесты раздела рядом; `shared/` — инфраструктура и UI без знания
о разделах. `shared` не импортирует `features` и `app`.

## Правила изменения

В `admin/` для вкладки «Финансы» используй типы из `src/shared/api/generated/bff.ts`
и `api()` из `shared/api/api`. Остальные экраны пока сверяют ручные типы с Admin BFF.
Оба приложения используют общий `createApi` из `frontend/shared/api` со своим HTTP-клиентом.

- **Типы Web BFF не пишутся руками.** `pnpm gen` строит `src/shared/api/generated/bff.ts` и
  zod-схемы из OpenAPI Web BFF; файлы не хранятся в git. Поле изменилось в BFF — ошибка появится в `tsc`.
- **Коды прав — тип `PermissionCode`** из `src/shared/api/generated/permissions.ts`, его строит
  `pnpm gen` из `services/*/permissions.yaml`. Строковые параметры с кодом права так и типизируются.
- **Вызовы Web BFF — через `api()`** из `shared/api/bff`. `request` — только для путей, собранных
  во время работы (общий механизм реестров).
- **Формы в `web/` проверяются по контракту:** `validation.check(form, '/api/v1/...', body)`. Обязательность,
  длины и форматы не дублируются вручную; ошибка ставится на поле с `name`, равным пути в запросе.
- **Тексты — через переводы:** ключ в `shared/i18n/ru.ts` и `en.ts`, в компоненте —
  `translate('ключ')`. Пользовательские данные не переводятся.
- Новая форма — в `features/<раздел>`; в `shared` переносится только то, что не зависит от
  предметной области. Импорты из конкретных файлов, без `index.ts` с переэкспортом.
- **История изменений:** подписи полей — в `features/<раздел>/…History.ts`, а тест рядом
  (`shipmentHistory.test.ts`, `salesHistory.test.ts`, `contractHistory.test.ts`) сверяет их число
  с числом полей истории на сервере (`src/domain/audit.hpp` сервиса). Новое поле истории — новая
  подпись и новое число в тесте.
- Стили пока общие в `app/style.css`; переименование классов и унификация стилей двух
  приложений — отдельная задача.

## Команды

Из `frontend/web` или `frontend/admin`: `pnpm gen` (типы своего BFF и `PermissionCode`), `pnpm test` (Vitest, тесты `*.test.ts(x)` рядом с кодом),
`pnpm build` (включает `tsc`), `pnpm check-format` / `pnpm format`, `pnpm dev`.
