# Admin BFF: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Устройство —
[docs/architecture/admin-bff.md](../../docs/architecture/admin-bff.md), [README.md](README.md),
интерфейс — `docs/admin-ui.md`.

## Что это

API для `frontend/admin`. Не хранит организации, конфиги, переводы и права — только браузерные
сессии. Адаптирует контракты Configs, Organizations, Localization, Transport Locations,
Logistics (настройки поставок), Sales, Finance и Contracts.

## Правила изменения

- Простые прокси — во views: типизированный вызов сервиса с bearer-токеном и преобразование.
  Компонентов, повторяющих методы клиента, нет.
- Платформенные права сессии запрашиваются у Organizations при каждом чтении и не кешируются.
- Собственных проверок доступа нет: права и редакции проверяют сервисы-владельцы.
- Произвольные значения динамических конфигов остаются JSON — это часть контракта.

## Тесты

`make test-debug SERVICE=admin_bff`; фронтенд — `pnpm test` в `frontend/admin`.
