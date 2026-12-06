# Organizations: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты —
[docs/architecture/organizations-components.md](../../docs/architecture/organizations-components.md),
права — `docs/permissions.md`, организации — `docs/organizations.md`.

**Сервис участвует в пересмотре модели прав.** Каталог прав, роли, синхронизацию и
платформенный доступ не меняй без явной задачи; правила появятся после завершения пересмотра.

## Владеет данными

База `organizations`: организации, профили и членство сотрудников, роли и назначения прав,
каталоги прав сервисов, виды реестров по ролям, `change_log`, `platform_access_audit`.

## Не владеет

Учётные записи и пароли — в Keycloak (Admin API через `KeycloakUsers`).

## Кто вызывает

Почти все сервисы и оба BFF: проверка членства и прав организации, справочник сотрудников.
Middleware сервисов получает права выбранной организации отсюда.

## Правила изменения

- Вызовы Keycloak — вне транзакций PostgreSQL. Доступ проверяется до вызова и повторно под
  блокировкой организации перед записью; общей транзакции с Keycloak нет.
- Изменение сотрудников и ролей держит блокировку организации и защиту последнего администратора.
- Проверка членства не заменяет проверку разрешения.
- Временный пароль нового сотрудника в журнал не попадает.
- Ошибки Keycloak обрабатываются явно; невалидный ответ даёт безопасный 503, отмена и
  технические ошибки клиента не выдаются за недоступность провайдера.

## Где что лежит

`src/components/` — `organizations`, `members`, `roles`, `access`, `registry_defaults`,
`permission_catalog`, `permission_cleanup`, `keycloak_users`; проверки доступа — `src/domain/access.hpp`,
`src/domain/permissions.hpp`; ключи журнала — `src/storage/journal_keys.hpp`.

## Тесты

`make test-debug SERVICE=organizations`; `tests/test_organizations.py`, `test_permission_catalog.py`,
`test_platform_access.py`.
