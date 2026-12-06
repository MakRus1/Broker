# Notifications: правила для агентов

Общие правила — корневой [AGENTS.md](../../AGENTS.md). Компоненты —
[docs/architecture/notifications-components.md](../../docs/architecture/notifications-components.md),
доставка и **добавление нового события** — [README.md](README.md#добавление-нового-события).

## Владеет данными

База `notifications`: журнал принятых событий и личные уведомления пользователей.

## Не владеет

`organizations` — доступ к организации при чтении уведомлений.

## Кто вызывает

`logistics` и `sales` — публикуют события через outbox (`notifications.publish`); `web_bff` — входящие.

## Правила изменения

- Новое событие: payload и конверт в OpenAPI, ссылка в `PublishedEvent.oneOf`, `make gen`,
  преобразование в `src/converters/notification_delivery.hpp`. Источник пишет событие в outbox
  в транзакции бизнес-изменения, ID события постоянный для всех повторов.
- Приём события и создание уведомления — одна транзакция. Повтор с тем же содержимым успешен,
  с другим — конфликт.
- Получатель определяется проверенным токеном. Недоступность Organizations запрещает операцию.
- Тяжёлые правила и внешнюю отправку не выполнять внутри транзакции приёма.

## Где что лежит

`src/components/` — `event_acceptance`, `inbox`; преобразования — `src/converters/`.

## Тесты

`make test-debug SERVICE=notifications`; `tests/test_notifications.py`.
