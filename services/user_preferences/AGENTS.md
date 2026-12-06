# User Preferences: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Устройство —
[docs/architecture/user-preferences-components.md](../../docs/architecture/user-preferences-components.md),
[README.md](README.md), `docs/registry-preferences.md`.

## Владеет данными

База `user_preferences`: личные настройки по ключу (реестры, избранное). Значение сервис не
интерпретирует.

## Правила изменения

- Пользователь определяется только проверенным токеном (issuer и subject); ID пользователя
  в теле запроса не принимается.
- Перед каждой операцией проверяется членство через Organizations; отказ или некорректный ответ
  запрещает операцию.
- Значение до 64 КиБ, запись с проверкой ожидаемой редакции, конфликт — `preference_changed`.
- Новый вид настроек не требует нового компонента: это новый ключ.

## Кто вызывает

Только `web_bff`. Ролевые виды реестров хранит Organizations, объединяет их `web_bff`.

## Тесты

`make test-debug SERVICE=user_preferences`; `tests/test_preferences.py`.
