# Localization: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты —
[docs/architecture/localization-components.md](../../docs/architecture/localization-components.md),
[README.md](README.md), процесс переводов — `docs/localization.md`.

## Владеет данными

База `localization`: исходные тексты, общие переводы, переопределения организаций, черновики
редактора и опубликованные каталоги.

## Не владеет

`organizations` — членство при чтении каталога организации.

## Кто вызывает

`web_bff` (каталог, публичные переводы входа) и `admin_bff` (редактор).

## Правила изменения

- Исходные тексты регистрируются с проверкой ru/en; параметры существующего ключа менять нельзя.
- Сохранение черновика (`SaveDraft`) и публикация (`PublishDraft`) — разные сценарии; оба
  блокируют каталог и сверяют версию. Перед публикацией черновик проверяется заново.
- Переводы входа нельзя переопределить для организации; публичная ручка отдаёт только их.
- Ошибка проверки членства не разрешает чтение.
- Права: `localization.read`, `localization.write`, `localization.register`.

## Тесты

`make test-debug SERVICE=localization`; `tests/test_catalog.py`, `test_editor.py`.
