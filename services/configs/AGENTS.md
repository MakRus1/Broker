# Configs: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Устройство —
[docs/architecture/configs-components.md](../../docs/architecture/configs-components.md),
[README.md](README.md), `docs/dynamic-configs.md`, `docs/config-drafts.md`.

## Владеет данными

База `configs`: опубликованные ревизии JSON-конфигов, черновики, аудит. Ревизия неизменяема.

## Не владеет

Схемами конфигов: они лежат в `schemas/configs` и `schemas/config_contexts` и описываются
сервисами-потребителями.

## Кто вызывает

Сервисы — через протокол dynamic-config userver; `admin_bff` — управление.

## Правила изменения

- Новый конфиг: схема в `schemas/configs/<service>/`, подключение в сервисе. Изменение схемы
  затрагивает Configs и подключившие её сервисы, поэтому Configs выкатывается первым.
- Публикация и черновики — у одного владельца `ConfigStore`: подтверждение проверяет базовую
  версию, создаёт ревизию и закрывает черновик с аудитом одной транзакцией.
- Глобальная блокировка публикации, один активный черновик, запрет менять чужой черновик.
- Права: `configs.read`, `configs.write`, `configs.approve`.

## Тесты

`make test-debug SERVICE=configs`, затем Admin BFF как зависимый.
