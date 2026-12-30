# Broker

Основа модульной логистической платформы: C++20, userver **3.2**, PostgreSQL и gRPC.
Версии userver, CMake, Ninja и clang-format зафиксированы в `tools/versions.env`.
Реализованы модули продаж (`sales`), поставок и перевозок (`logistics`),
финансов (`finance`), контрагентов, договоров, организаций и уведомлений, а также Web BFF,
Admin BFF и веб-интерфейсы в `frontend/`. Рейсы морской линии, внешние обмены (1С, порты,
агенты) и ЭДО пока не реализованы; миграция старого Broker не выполнена.
`services/broker` — демонстрационный сервис для проверки платформы и кодогенерации.

## Быстрый старт через Docker

Установите Docker Desktop и запустите Docker Engine. На Linux нужен Docker Engine.
На Windows храните checkout в файловой системе WSL2. На macOS используется Linux-контейнер
для родной архитектуры, без обязательной эмуляции amd64.

```sh
make docker-pull
make docker-test-debug
make docker-test-release
```

Готовые окружения с userver скачиваются из GHCR по digest в `tools/container-images.json`.
CI и Dev Container используют опубликованный образ; userver в каждом PR не пересобирается.
Первое скачивание может занять время из-за размера образа.
Локальная пересборка доступна через `make docker-image`; для ее использования задайте
`DOCKER_IMAGE=broker-dev:userver-3.2`. Открытие в VS Code: **Dev Containers: Reopen in Container**.
Внутри контейнера команды выполняются без префикса `docker-`.

## Полный локальный стенд

`make local-up` запускает приложения, отдельные PostgreSQL, миграции, начальные конфиги,
Collector, Prometheus, Grafana, Loki и Tempo без Kafka. `make local-check` проверяет
сквозную трассу, логи, метрики и обновление конфига без перезапуска.
[Команды, адреса и хранение данных](docs/local-environment.md).

## Нативная сборка macOS

Command Line Tools предоставляют Clang и SDK; IDE Xcode устанавливать не требуется.
Редактором может быть VS Code.

```sh
xcode-select --install
# Установите Homebrew по инструкции https://brew.sh, если он отсутствует.
./scripts/install-deps-macos.sh
export PATH="$(brew --prefix)/opt/python@3.12/libexec/bin:$(brew --prefix)/opt/postgresql@16/bin:$PATH"
make doctor
make gen
make test-debug
```

Подробности, ограничения проверки и разделение окружений: [docs/development.md](docs/development.md).

## Кодогенерация и сервисы

```sh
make gen SERVICE=broker
make check-gen-all check-format
make test-tools
make new-service NAME=orders POSTGRES=1 GRPC=1
make test-debug SERVICE=orders
```

Команда `make check-gen-all` подготавливает окружение один раз и запускает до двух
проверок одновременно. Она проверяет каждый каталог сервиса, контрактный пример
`tests/fixtures/contract_service`, миграции и конфигурации. При ошибке в журнале
виден путь сервиса. Остальные проверки продолжаются, команда завершается с ошибкой.

В GNU Make явный лимит `-j` задаёт параллельность. Для сравнения выполните
`make -j1 check-gen-all` и `make -j2 check-gen-all`. Отдельно измеряйте
`make check-format`. При совместном запуске `make -j2 check-gen-all check-format`
обе цели ждут завершения общей подготовки `.venv-gen`.

Каждый путь имеет ровно один HTTP-метод и каталог `src/views/<path>/`.
Namespace и имя клиентского метода выводятся из пути; operationId запрещен.
Ручной код не перезаписывается. Генерируемые DTO и обработчики находятся в каталоге сборки.
Проверка `check-gen-all` не исправляет файлы: устаревший контракт требует явного `make gen`.
`make gen` также работает из каталога сервиса без SERVICE.
SQL-запросы генерируются из `postgresql/queries`; `src/deps.hpp` общий на сервис.
Метаданные логов и трасс автоматически добавляет middleware.
Новый сервис автоматически получает `/ping`, и `/metrics` на служебном listener.

Структура сервиса: [docs/service-layout.md](docs/service-layout.md).
Подключение БД, gRPC и библиотек: [docs/service-manifest.md](docs/service-manifest.md).
Надёжная доставка сообщений: [подключение outbox и нового обработчика](docs/outbox.md).

Поддерживаемый OpenAPI-контракт: [docs/codegen.md](docs/codegen.md).
Логирование, метрики и трассировка: [docs/observability.md](docs/observability.md).

## Проверки

CI запускает Python-проверки, выборочные тесты сервисов, чистые Debug/Release-сборки,
ASan/UBSan и Debug на arm64. Отдельный тестовый сервис проверяет скомпилированный кодоген.
Четыре варианта создания сервиса также собираются и тестируются в изолированной копии.

Наличие workflow не означает, что проверки уже прошли: результаты исходной стабилизации
платформы (17 октября 2026) записаны в [docs/validation.md](docs/validation.md), а текущее
состояние проверок показывает CI в GitHub Actions.

Образы окружения, публикация и обновление: [docs/container-images.md](docs/container-images.md).

Серверные HTTP-контракты: `services/<service>/docs/api`, общие модели —
`services/<service>/docs/components/schemas`. Клиенты генерируются при сборке из этих же
файлов поставщика. Подключение типизированных клиентов через service.yaml:
[документация](docs/client-codegen.md).

Динамические конфиги: [схемы, контексты и C++ API](docs/dynamic-configs.md),
[сервис configs](services/configs/README.md). Миграции БД именуются
`postgresql/schemas/<service>/V0001__migration_name.sql`; автоматического применения
к уже существующей БД пока нет.

Административный API Configs защищен OIDC/Keycloak: [настройка и локальный стенд](docs/auth.md).

Админка Configs: http://localhost:13080 после `make local-up`; [запуск и разработка](docs/admin-ui.md).

Личный сервер K3s на Windows/Multipass: [staging и сервисные образы](docs/staging.md).

Пользовательское рабочее место логиста: [запуск и первый сценарий](docs/web-ui.md).
