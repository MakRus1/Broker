# Стенд реестра перевозок с нуля

[Результаты, протокол измерений и SQL](registry-logistics.md) относятся к локальному проекту Docker Compose `brk291`. Ниже есть полный сценарий для macOS arm64. Все пути считаются от корня репозитория в версии PR. Нужна локальная Docker Desktop с Compose v2 (`wait`, `up --wait`), свободные порты 14080 и 18888, Python 3.12, Node.js 24, pnpm 11.25 и Яндекс Браузер. В измерениях использовали 18 CPU, 7,75 ГиБ и браузер 26.12.0.0. Запускать без других нагрузочных тестов и сборок.

## Подготовить зависимости

Если есть готовые зависимости, переходите к извлечению. Для новой машины в отдельной копии на коммите PR один раз нужны доступ к реестрам пакетов и образов и загрузка исходников jwt-cpp. Настройки Docker должны разрешать монтирование `/private/tmp`. Пример для Bash, все блоки выполняются в одной оболочке.

```sh
set -euo pipefail
export BROKER="$(pwd)"
export BROWSER_PATH="/Applications/Yandex.app/Contents/MacOS/Yandex"
git cat-file -e 9d544139d4bf696ef267b44aeb7be51bdf199085^{commit}
deps=$(mktemp -d /private/tmp/registry-deps.XXXXXX)
npm install --prefix "$deps" --ignore-scripts playwright@1.62.1
export NODE_PATH="$deps/node_modules"
bash scripts/openapi_gen/ensure_venv.sh
(cd frontend/web && pnpm install --frozen-lockfile)
make docker-pull
python3.12 - <<'PY'
import json, subprocess
images = json.load(open("tools/local/images.json"))["images"]
for name in ("postgres", "keycloak"):
    subprocess.run(["docker", "pull", images[name]], check=True)
PY
make docker-cmake-release SERVICE=logistics
jwt=build-release/_deps/broker_jwt_cpp-src
test ! -e "$jwt"
mkdir -p "$jwt"
curl -fsSL "$(awk '$1=="URL" {print $2; exit}' libs/auth/CMakeLists.txt)" -o "$deps/jwt.tar.gz"
hash=$(awk '$1=="URL_HASH" {sub(/^SHA256=/, "", $2); print $2; exit}' libs/auth/CMakeLists.txt)
echo "$hash  $deps/jwt.tar.gz" | shasum -a 256 -c -
tar -xzf "$deps/jwt.tar.gz" -C "$jwt" --strip-components=1
```

`make docker-cmake-release` подготавливает окружения userver на томе `broker-linux-arm64-build-release`. Из него берутся только `venv-*` для сборки в новом пустом томе. При уже подготовленных зависимостях достаточно задать `BROKER`, `BROWSER_PATH` и `NODE_PATH` до каталога node_modules с Playwright. Перед измерениями проверьте локальный контекст Docker.

## Извлечь и запустить

Этот блок извлекает 12 файлов из именованных секций ниже, берёт клиент из PR и единственный SQL из отчёта. Можно прочитать файлы в `$kit` до запуска. Секреты генерирует штатная функция `prepare` в новом каталоге с ограниченным доступом. Не выводите режим `client` в консоль, не включайте `set -x` и не публикуйте `.local`, дампы, профили или логи со сведениями о сессии.

```sh
kit=$(mktemp -d /private/tmp/registry-kit.XXXXXX)
python3.12 - "$kit" <<'PY'
import re, shutil, sys
from pathlib import Path
out = Path(sys.argv[1]).resolve()
docs = Path("docs/performance")
text = (docs/"registry-lab.md").read_text()
chunks = re.findall(r"^### `([a-z0-9_./]+)`\n\n```[a-z]+\n(.*?)^```$", text, re.M | re.S)
assert len(chunks) == len(dict(chunks)) == 12
for name, source in chunks:
    path = (out/name).resolve()
    assert out in path.parents and not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(source)
sql, = re.findall(r"^```sql\n(.*?)^```$", (docs/"registry-logistics.md").read_text(), re.M | re.S)
(out/"bench/seed.sql").write_text(sql)
shutil.copyfile("scripts/performance/registry.py", out/"bench/registry.py")
PY
python3.12 -B -m unittest tests.test_performance_registry
bash "$kit/replay.sh"
```

### Что проверяет запуск

1. Сценарий прерывается, если проект, тома, контейнеры или сеть заняты. Из Git экспортируется 9d544139 в новый каталог. Его путь печатается перед сборкой. Для замера от 30 декабря вспомогательные сервисы были сохранены от 6a961aa7, Web BFF и Logistics собраны из дерева 9d544139. Чистый повтор собирает все восемь сервисов из 9d544139. Для воспроизведения исходной серии замените SHA в `git archive` на 6a961aa7153f9613917bfc0eaaa8a4c13cb754c9 и используйте отдельное чистое окружение. Это повтор протокола, результаты будут зависеть от машины и кэшей.
2. `lab.py` сокращает штатную конфигурацию до нужных сервисов, назначает пустые тома, квоты и закрытую сеть. Только прокси публикует Web и Keycloak на 127.0.0.1. PostgreSQL Web применяет миграцию сессий при первом запуске. Для остальных БД отрабатывают штатные миграции. `keycloak-setup` создаёт пользователей, `logistics-setup` привязывает их к организации, `seed` загружает локальные конфиги. Вход под reviewer проверяет идентификатор организации и право `transportations.read`.
3. Скрипт проверяет восемь перевозок в браузере и через API. Для отдельной короткой проверки запускайте `SMOKE_ONLY=1 bash "$kit/replay.sh"` вместо полного сценария на чистом стенде. Для полной серии второй PostgreSQL загружает свою схему и 100 тысяч перевозок. Меняется только подключение Logistics. При ошибке проверяйте `build291.log`, статусы `docker compose -p brk291 -f .local/lab.yaml ps -a` и локальные журналы в **каталоге запуска**.
4. `trial` проверяет большую выборку, `full` измеряет появление строк после открытия с загрузкой страницы, `warm` повторяет переход без перезагрузки. В двух последних сериях пропускается итерация 0. Для API `watch.py` одновременно снимает CPU, ожидания БД и метрики сервисов, `quotas.py` пишет счётчики cgroup. Сравнения при двух и четырёх CPU идут отдельно, Web BFF при 25 запросах и PostgreSQL Logistics при 50. Исходная квота возвращается в `finally`.
5. `replay.sh` останавливает свой проект при выходе. Тома и файлы остаются на месте. После прерывания проверьте `docker compose -p brk291 -f .local/lab.yaml stop` в каталоге запуска. Не используйте оставшиеся тома для нового замера. Для повторного запуска нужен отдельный чистый Docker или проверенное отсутствие всех ресурсов brk291.

В `results` остаются JSONL с исходными отсчётами. Для пересчёта выполните в каталоге запуска `python3.12 -B bench/summary.py results && python3.12 -B bench/finish.py`. Первая команда сохраняет промежуточный файл `results/registry-logistics-summary.json`. Вторая проверяет все интервалы и только после успешной проверки атомарно заменяет итоговый файл. При ошибке предыдущий итог остаётся на месте и относится к прежнему запуску. Полученный `results/registry-logistics-results.json` содержит 12 ступеней API с мониторингом, две серии браузера по 20 открытий после прогрева и по шесть интервалов на каждый контроль CPU. Для каждого интервала обязательны показатели очереди задач и ожидания соединений у Web BFF, Logistics, Organizations и Counterparties. Нулевое значение допустимо. Если показатель отсутствует, расчёт завершается с ошибкой. Совпадение числа запросов с опубликованным отчётом не требуется.

## Сборка, подключение и запуск

### `replay.sh`

```bash
#!/bin/bash
# Запуск в новом каталоге с отдельными БД. Нужны зависимости локального SDK и Web от той же версии.
set -euo pipefail
kit="$(cd "$(dirname "$0")" && pwd)"
repo=${BROKER:?Путь к локальной копии Broker}
py="$repo/.venv-gen/bin/python"
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES
docker info >/dev/null
docker volume inspect broker-linux-arm64-build-release >/dev/null
test -d "$repo/build-release/_deps/broker_jwt_cpp-src/include"
test -x "$repo/frontend/web/node_modules/.bin/vite"
node -e 'require("playwright")'
test -x "${BROWSER_PATH:-/Applications/Yandex.app/Contents/MacOS/Yandex}"
test -z "$(docker ps -a -q --filter name=^/brk291-)"
test -z "$(docker ps -a --filter label=com.docker.compose.project=brk291 -q)"
test -z "$(docker volume ls -q --filter name=^brk291_)"
test -z "$(docker network ls -q --filter name=^brk291_)"
test -x "$py"
test -z "$(docker ps --filter label=forge.backend -q)"
for port in 14080 18888;do
 if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null;then echo "Порт $port занят"; exit 1;fi
done
cd "$(mktemp -d /private/tmp/brk291.XXXXXX)"
echo "Каталог запуска $PWD"
git -C "$repo" archive 9d544139d4bf696ef267b44aeb7be51bdf199085 |tar -x
cp -R "$kit"/{bench,lab.py,relay.py,bringup.sh} .
"$py" -c 'import sys,runpy;sys.path.insert(0,"scripts");runpy.run_path("scripts/local-env.py")["prepare"]()'
mkdir -p build-release frontend/web/src/shared/api/generated
docker run --name brk291-builder --rm --network none --pull never --memory=6g --cpus=6 -u 0 -e PIP_NO_INDEX=1 \
  -v broker-linux-arm64-build-release:/offline:ro -v "$PWD:/workspaces/broker:ro" \
  -v brk291_release:/workspaces/broker/build-release -v "$repo/build-release/_deps/broker_jwt_cpp-src:/tmp/jwt:ro" \
  -w /workspaces/broker ghcr.io/makrus1/broker-dev@sha256:beeb3ce65b61b238baddf2d74f709be3516480aae24c28a54ebf8e5edb67d016 bash -ec '
  cp -a /offline/venv-* build-release/
  export PYTHONPATH=$PWD
  cmake --preset release -B build-release -DBUILD_TESTING=OFF -DBROKER_SERVICES="logistics web_bff configs organizations user_preferences counterparties localization notifications" \
    -DBROKER_SHARED_CONTRACTS=OFF -DCMAKE_MAKE_PROGRAM=/opt/broker/venv/bin/ninja -DPython3_EXECUTABLE=/opt/broker/venv/bin/python \
    -DFETCHCONTENT_FULLY_DISCONNECTED=ON -DFETCHCONTENT_SOURCE_DIR_BROKER_JWT_CPP=/tmp/jwt
  ninja -C build-release -j5 logistics web_bff configs organizations user_preferences counterparties localization notifications' > build291.log 2>&1
tail -10 build291.log
(
 cd frontend/web
 cp -R "$repo/frontend/web/node_modules" .
 node ../shared/api/openapi-types.mjs web_bff src/shared/api/generated/bff.ts --schemas src/shared/api/generated/bffSchemas.ts
 node ../shared/api/permission-codes.mjs organization src/shared/api/generated/permissions.ts
 node_modules/.bin/tsc --noEmit
 node_modules/.bin/vite build
)
"$py" lab.py
sed -i '' 's/logs: both/logs: default/g;s/tracing: both/tracing: default/g' .local/{web_bff,logistics,configs,counterparties,notifications,organizations,localization,user_preferences}.yaml
sed -i '' 's|127.0.0.1:15433/web_bff|postgres-web:5432/web_bff|' .local/web_bff.yaml
sed -i '' 's|postgres-logistics:5432/logistics|postgres-logistics:5432/brk291_perf|' .local/logistics.yaml
dc(){ docker compose -p brk291 -f .local/lab.yaml "$@"; }
dc config --quiet
finish() {
  if [[ -n "${observer:-}" ]];then
    touch results/api-finished
    wait "$observer" || true
  fi
  dc stop
}
trap finish EXIT
jobs=(keycloak-setup migrate-logistics migrate-configs migrate-counterparties
      migrate-organizations migrate-user_preferences migrate-localization migrate-notifications)
dc up -d --no-build postgres-web access "${jobs[@]}"
for job in "${jobs[@]}";do
  dc wait "$job"
  test "$(docker inspect -f '{{.State.ExitCode}}' "$(dc ps -aq "$job")")" = 0
done
dc up -d --wait --no-deps postgres-web
org=11111111-1111-4111-8111-111111111111
seed() {
  docker exec -i "$1" psql -X -U testsuite -d brk291_perf -v rows="$2" -v org="$org" <bench/seed.sql
}
seed brk291-postgres 8
bash bringup.sh
bash bench/start.sh smoke
bash bench/start.sh api
if [[ "${SMOKE_ONLY:-0}" == 1 ]];then exit 0;fi

dc up -d --wait --no-deps large
docker exec -i brk291-large psql -X -U testsuite -d brk291_perf -v ON_ERROR_STOP=1 <.local/logistics.sql
seed brk291-large 100000
sed -i '' 's|postgres-logistics:5432/brk291_perf|large:5432/brk291_perf|' .local/logistics.yaml
grep -q 'large:5432/brk291_perf' .local/logistics.yaml
docker compose -p brk291 -f .local/full.yaml up --no-deps --force-recreate -d logistics
sleep 5
docker exec brk291-large psql -X -U testsuite -d brk291_perf -Atc \
  'select (select count(*) from shipments),(select count(*) from transportations),
          (select count(*) from route_segments),(select count(*) from route_segment_executions)' |
  grep -Fx '10000|100000|20000|100000'

mkdir results
bash bench/start.sh trial >results/trial.jsonl
bash bench/start.sh full >results/browser.jsonl
python3.12 -B bench/quotas.py >results/quotas.jsonl &
observer=$!
python3.12 -B bench/watch.py results
touch results/api-finished
wait "$observer"
observer=
python3.12 -B bench/summary.py results | tee results/summary
node bench/browser.cjs warm >results/warm.jsonl
node bench/browser.cjs client | python3.12 -B bench/compare.py >results/check_cpu.jsonl
node bench/browser.cjs client | python3.12 -B bench/compare.py pg >results/check_pg.jsonl
python3.12 -B bench/finish.py
```

### `lab.py`

```python
from pathlib import Path
import yaml,copy
r=Path.cwd()
a=yaml.safe_load(Path('.local/compose.yaml').read_text())
s=a['services']
apps='configs counterparties organizations user_preferences localization logistics notifications'.split()
keep=set(apps+['web_bff','keycloak','postgres-keycloak','keycloak-setup','logistics-setup','localization-register','seed'])
for n in apps: keep.update(['postgres-'+n,'migrate-'+n])
s={n:copy.deepcopy(v) for n,v in s.items() if n in keep}
s['postgres-web']=copy.deepcopy(s['postgres-logistics'])
w=s['postgres-web'];w.pop('networks');w['environment']['POSTGRES_DB']='web_bff'
w['volumes']=['postgres-web:/var/lib/postgresql/data',str(next(r.glob('services/web_bff/postgresql/schemas/web_bff/*.sql')))+':/docker-entrypoint-initdb.d/web.sql:ro']
w['healthcheck']['test'][1]=w['healthcheck']['test'][1].replace('logistics','web_bff')
s['web_bff']['environment']={'DB_CONNECTION':'postgresql://testsuite:testsuite@postgres-web:5432/web_bff'}
s['web_bff']['depends_on']['postgres-web']={'condition':'service_healthy'}
for n,x in s.items():
 x.pop('env_file',None)
 x.pop('ports',None)
 x['pull_policy']='never'
 if n in ('web_bff','logistics','postgres-logistics'):
  x['cpus']=2
  x['mem_limit']='768m' if n.startswith('postgres') else '1g'
  x['container_name']='brk291-'+('postgres' if n.startswith('postgres') else n)
 if 'depends_on' in x:x['depends_on']={k:v for k,v in x['depends_on'].items() if k in s}
 if 'volumes' in x:x['volumes']=[v.replace('build:/workspaces/broker/build-local','release:/workspaces/broker/build-local:ro').replace('web-ui:/web-ui:ro',str(r/'frontend/web/dist')+':/web-ui:ro') for v in x['volumes'] if not v.startswith('venv:')]
s['postgres-logistics']['environment']['POSTGRES_DB']='brk291_perf'
s['postgres-logistics']['healthcheck']['test'][1]=s['postgres-logistics']['healthcheck']['test'][1].replace('logistics','brk291_perf')
s['migrate-logistics']['command'][6]='brk291_perf'
s['logistics'].setdefault('environment',{})['DB_CONNECTION']='postgresql://testsuite:testsuite@postgres-logistics:5432/brk291_perf'
s['seed']['depends_on']['logistics-setup']={'condition':'service_completed_successfully'}
s['configs']['depends_on']['keycloak-setup']={'condition':'service_completed_successfully'}
s['init']={'image':s['configs']['image'],'pull_policy':'never','user':'0','volumes':['logs:/logs','cache:/cache'],'command':['chown','1001:1001','/logs','/cache']}
for name in apps+['web_bff','keycloak-setup']:
 s[name]['depends_on']['init']={'condition':'service_completed_successfully'}
for name in apps[1:]+['web_bff']:
 s[name]['depends_on']['configs']={'condition':'service_healthy'}
volumes={v.split(':')[0]:{} for x in s.values() for v in x.get('volumes',[]) if not v.startswith('/')}
volumes['release'] = {'external': True, 'name': 'brk291_release'}
d=dict(name='brk291',networks={'default':{'internal':True}},services=s,volumes=volumes)
p=Path('.local/lab.yaml')
d['networks']['loopback']={}
d['services']['access']=dict(image=d['services']['configs']['image'],pull_policy='never',user='1001:1001',networks=['default','loopback'],ports=['127.0.0.1:14080:14080','127.0.0.1:18888:18888'],volumes=[str(Path('relay.py').resolve())+':/relay.py:ro'],command=['python3','-B','/relay.py'],read_only=True,cap_drop=['ALL'])
x=copy.deepcopy(d['services']['postgres-logistics'])
x['volumes']=['large:/var/lib/postgresql/data']
x.pop('networks')
x['container_name']='brk291-large'
d['services']['large']=x
d['volumes']['large']={}
p.write_text(yaml.safe_dump(d))
d['services']['logistics']['environment']['DB_CONNECTION']='postgresql://testsuite:testsuite@large:5432/brk291_perf'
Path('.local/full.yaml').write_text(yaml.safe_dump(d))
```

### `relay.py`

```python
import asyncio
async def proxy(r,w,host,port):
    try:
        s,t=await asyncio.open_connection(host,port)
        async def copy(a,b):
            try:
                while data:=await a.read(65536):
                    b.write(data)
                    await b.drain()
            finally:b.close()
        await asyncio.gather(copy(r,t),copy(s,w),return_exceptions=True)
    finally:w.close()
async def main():
    async def serve(local,host,remote):
        server=await asyncio.start_server(lambda r,w:proxy(r,w,host,remote),'0.0.0.0',local)
        await server.serve_forever()
    await asyncio.gather(serve(14080,'web_bff',8280),serve(18888,'keycloak',8080))
asyncio.run(main())
```

### `bringup.sh`

```bash
#!/bin/bash
set -eu
dc(){ docker compose -p brk291 -f .local/lab.yaml "$@"; }
dc up -d --no-deps --wait --wait-timeout 65 configs
dc up -d --no-deps organizations
sleep 3
dc run --no-deps --rm logistics-setup
dc run --no-deps --rm seed
dc up -d --no-deps counterparties logistics notifications user_preferences localization
sleep 3
dc run --no-deps --rm localization-register
dc up -d --no-deps web_bff
for i in {1..40};do
 if curl -sf --noproxy '*' http://127.0.0.1:14080/ -o /dev/null;then exit 0;fi
 sleep 1
done
exit 1
```

## Браузер и нагрузка

### `bench/start.sh`

```bash
#!/bin/bash
set -euo pipefail
sdk=ghcr.io/makrus1/broker-dev@sha256:beeb3ce65b61b238baddf2d74f709be3516480aae24c28a54ebf8e5edb67d016
client=(docker run --rm --pull never --network brk291_default -v "$PWD/bench:/bench:ro" --read-only --cap-drop ALL -u 1001:1001)
if [[ "$1" == trial || "$1" == smoke || "$1" == full ]];then
 node bench/browser.cjs "$1"
elif [[ "$1" == api ]];then
 shift
 node bench/browser.cjs client | "${client[@]}" --name brk291-client -i "$sdk" python3 -B /bench/registry.py "$@"
elif [[ "$1" == metrics ]];then
 "${client[@]}" --name brk291-observer "$sdk" python3 -B /bench/monitor.py
fi
```

### `bench/browser.cjs`

```js
const fs = require('node:fs'),
  { chromium } = require('playwright')
const origin = 'http://localhost:14080'
const mode = process.argv[2] || 'smoke'
const browserPath = process.env.BROWSER_PATH || '/Applications/Yandex.app/Contents/MacOS/Yandex'
;(async () => {
  const b = await chromium.launch({
    executablePath: browserPath,
    headless: true,
    args: ['--disable-background-networking', '--no-first-run'],
  })
  try {
    const context = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' })
    const p = await context.newPage()
    p.setDefaultTimeout(15000)
    await p.route('**/*', (r) =>
      ['http://localhost:14080', 'http://localhost:18888'].includes(
        new URL(r.request().url()).origin,
      )
        ? r.continue()
        : r.abort(),
    )
    p.on('response', (x) => {
      if (x.status() >= 400) console.error('HTTP', x.status(), new URL(x.url()).pathname)
    })
    await p.goto(origin + '/auth/login?language=ru')
    await p.locator('#username').fill('reviewer')
    await p
      .locator('#password')
      .fill(JSON.parse(fs.readFileSync('.local/auth-secrets.json', 'utf8'))['reviewer-password'])
    await Promise.all([
      p.waitForURL(origin + '/'),
      p.locator('input[type=submit],button[type=submit]').first().click(),
    ])
    await p.unrouteAll({ behavior: 'wait' })
    const session = await p.evaluate(async () => {
      let r = await fetch('/api/session')
      if (!r.ok) throw Error('session ' + r.status)
      return r.json()
    })
    if (
      session.organization_id !== '11111111-1111-4111-8111-111111111111' ||
      !session.permissions.includes('transportations.read')
    )
      throw Error('Проверить организацию и права')
    if (mode === 'client') {
      const cookie = (await context.cookies(origin)).find((x) => x.name === 'broker_web')
      if (!cookie) throw Error('Сессия не получена')
      process.stdout.write(
        JSON.stringify({ cookie: cookie.name + '=' + cookie.value, csrf: session.csrf_token }) +
          '\n',
      )
      return
    }
    console.log(JSON.stringify({ version: b.version(), mode, viewport: p.viewportSize() }))
    await p.waitForTimeout(1000)
    let requests = 0
    const warm = mode === 'warm'
    p.on('request', (r) => {
      if (r.url().endsWith('/api/v1/transportations/list')) requests++
    })
    for (let i = 0; i < (warm || mode === 'full' ? 21 : mode === 'trial' ? 3 : 1); i++) {
      const before = requests
      const response = warm
        ? null
        : p.waitForResponse(
            (r) =>
              r.url().endsWith('/api/v1/transportations/list') && r.request().method() === 'POST',
          )
      const timing = p.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const start = performance.now(),
              selector = '.transportation-registry:not([hidden]) tbody tr'
            const obs = new MutationObserver(() => {
              const row = [...document.querySelectorAll(selector)].find(
                (r) => r.offsetHeight && /TEST\d{7}/.test(r.innerText),
              )
              if (!row) return
              obs.disconnect()
              clearTimeout(timer)
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve(performance.now() - start)),
              )
            })
            const timer = setTimeout(() => {
              obs.disconnect()
              reject(Error('Строка не появилась'))
            }, 15000)
            obs.observe(document.body, {
              childList: true,
              subtree: true,
              attributes: true,
              characterData: true,
            })
            location.hash = '/transportations'
          }),
      )
      const [r, ms] = await Promise.all([response, timing])
      if (warm) {
        await p.waitForTimeout(100)
        console.log(JSON.stringify({ i, ms, requests: requests - before }))
      } else {
        const data = await r.json()
        if (
          r.status() !== 200 ||
          data.items?.length !== (mode === 'smoke' ? 8 : 50) ||
          !data.items.every(
            (v, n) =>
              Array.isArray(v.route_segments) &&
              v.route_segments.length === 2 &&
              v.container_number === 'TEST' + String(n + 1).padStart(7, '0'),
          )
        )
          throw Error('Проверить ответ ' + r.status() + ' ' + data.items?.length)
        const t = r.request().timing()
        console.log(
          JSON.stringify({
            i,
            ms,
            rows: data.items.length,
            networkMs: t.responseEnd - t.requestStart,
          }),
        )
      }
      if (mode !== 'smoke') {
        await p.locator('.workspace-close:visible').last().click()
        await p.waitForFunction(
          () =>
            !location.hash.includes('transportations') &&
            !document.querySelector('.transportation-registry:not([hidden]) tbody tr'),
        )
        if (!warm) await p.goto(origin + '/', { waitUntil: 'networkidle' })
        await p.waitForTimeout(600)
      }
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e.message.split('\n')[0].split('?')[0])
  process.exitCode = 1
})
```

## Сбор и обработка показателей

### `bench/watch.py`

```python
import os,time,subprocess,sys,threading,json
from pathlib import Path
out=Path(sys.argv[1])
out.mkdir(exist_ok=True)
events=threading.Event()
names=['brk291-'+n for n in ('web_bff','logistics','large','postgres-web-1','organizations-1','counterparties-1','postgres-organizations-1','postgres-counterparties-1')]
def resource():
    with (out/'stats.jsonl').open('w') as f:
        while not events.is_set():
            data=subprocess.check_output(['docker','stats','--no-stream','--format','{{.Name}} {{.CPUPerc}} {{.MemUsage}}',*names],text=True)
            print(json.dumps({'at':time.time(),'values':{x[0][7:]:[float(x[1].rstrip('%')),x[2]] for x in map(str.split,data.splitlines())}}),file=f,flush=True)
            events.wait(1)
def waits():
    with (out/'pg.jsonl').open('w') as f:
        sql="select coalesce(wait_event_type,'CPU'),coalesce(wait_event,'ready'),count(*) from pg_stat_activity where datname=current_database() and state='active' and pid<>pg_backend_pid() group by 1,2"
        while not events.is_set():
            data=subprocess.check_output(['docker','exec','brk291-large','psql','-X','-U','testsuite','-d','brk291_perf','-Atc',sql],text=True)
            print(json.dumps({'at':time.time(),'values':data.splitlines()}),file=f,flush=True)
            events.wait(1)
threads=[threading.Thread(target=fn) for fn in (resource,waits)]
for t in threads:t.start()
with (out/'metrics.jsonl').open('w') as m:
    monitor=subprocess.Popen(['bash','bench/start.sh','metrics'],stdout=m)
    try:
        with (out/'series.jsonl').open('w') as log:
            subprocess.run(['bash','bench/start.sh','api','--isolated-100k'],stdout=log,check=True)
    finally:
        events.set()
        if monitor.poll() is None:subprocess.run(['docker','stop','-t','1','brk291-observer'])
        monitor.wait()
        for t in threads:t.join()
```

### `bench/monitor.py`

```python
"""Только численные показатели внутреннего стенда, без содержимого запросов."""
import json,re,time,urllib.request
from datetime import datetime,timezone

def fetch(name,port):
    with urllib.request.urlopen(f'http://{name}:{port}/metrics',timeout=3) as f:
        lines=f.read().decode().splitlines()
    result={}
    for line in lines:
        if line.startswith('#') or not line: continue
        key=line.split('{')[0].split()[0]
        if re.search(r'(tasks_queued|connections_waiting|connections_busy|tasks_active|connections_used|connections_active|task_queue_size)',key):
            value=float(line.split()[-1])
            result[key]=result.get(key,0)+value
    return result

while True:
    try:
        row={k:fetch(k,p) for k,p in [('web_bff',8282),('logistics',8212),('organizations',8132),('counterparties',8122)]}
        print(json.dumps({'at':time.time(),**row}),flush=True)
    except Exception as e: print(type(e).__name__,flush=True)
    time.sleep(2)
```

### `bench/quotas.py`

```python
import time,subprocess,json
from pathlib import Path
while not Path('results/api-finished').exists():
    record={'at':time.time()}
    for name in ['web_bff','logistics','large']:
        stats=subprocess.check_output(['docker','exec','brk291-'+name,'cat','/sys/fs/cgroup/cpu.stat'],text=True)
        record[name]={k:int(v) for k,v in map(str.split,stats.splitlines()) if k in ['nr_periods','nr_throttled','throttled_usec']}
    print(json.dumps(record),flush=True)
    time.sleep(5)
```

### `bench/summary.py`

```python
import json,sys,math,statistics
from pathlib import Path
from datetime import datetime
root=Path(sys.argv[1])
def read(name):
    return [json.loads(x) for x in (root/(name+'.jsonl')).read_text().splitlines() if x.startswith('{')]
def percentile(values,p):
    return sorted(values)[math.ceil(len(values)*p/100)-1]
def stats(values):
    return [round(f(values),2) for f in (min,statistics.median,max)]
cpu=read('stats')
wait=read('pg')
metrics=read('metrics')
series=read('series')
browser=read('browser')
def scoped(values,row):
    start=datetime.fromisoformat(row['start_utc']).timestamp()
    return [v for v in values if start<=v['at']<=start+row['seconds']]
report={'api':series,'browser':browser,'monitor':[]}
for row in series:
    a,b,c=(scoped(values,row) for values in (cpu,wait,metrics))
    item=dict(repeat=row['repeat'],workers=row['concurrency'],cpu_samples=len(a),pg_samples=len(b),metric_samples=len(c))
    if a:
        item['mean_cpu']={key:round(statistics.mean(x['values'][key][0] for x in a),2) for key in a[0]['values']}
    item['pg']={}
    for x in b:
        for record in x['values']:
            typ,event,count=record.split('|')
            key=typ+'/'+event
            item['pg'][key]=item['pg'].get(key,0)+int(count)
    item['peaks']={}
    for x in c:
        for name,val in x.items():
            if name=='at':continue
            for key,number in val.items():
                k=name+'/'+key
                item['peaks'][k]=max(number,item['peaks'].get(k,0))
    report['monitor'].append(item)
for level in [1,10,25,50]:
    rows=[r for r in series if r['concurrency']==level]
    if not rows:continue
    print(level,len(rows),*[stats([r[k] for r in rows]) for k in ('p50_ms','p95_ms','p99_ms','successful_rps')])
    sample=[x for x in report['monitor'] if x['workers']==level]
    print('CPU', {k:round(statistics.mean(x['mean_cpu'][k] for x in sample),1) for k in sample[0].get('mean_cpu',{})})
    print('Пиковые очереди', {k:max(x['peaks'].get(k,0) for x in sample) for k in sample[0]['peaks'] if 'wait' in k or 'queued' in k})
    print('БД',[x['pg'] for x in sample])
for key in ['ms','networkMs']:
    values=[x[key] for x in browser if x.get('i',0)>0]
    if values: print(key,len(values),stats(values),percentile(values,95))
print('Итого',sum(x['requests'] for x in series),sum(sum(x['errors'].values()) for x in series))
(root/'registry-logistics-summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
```

### `bench/compare.py`

```python
"""Контрольный замер при двух и четырёх CPU, Web BFF или PostgreSQL Logistics."""
import subprocess,json,time,sys
from pathlib import Path

def docker(*args):
    return subprocess.check_output(["docker",*args],text=True).strip()

def periods():
    return {c:{k:int(v) for k,v in map(str.split,docker('exec',c,'cat','/sys/fs/cgroup/cpu.stat').splitlines()) if k in ['nr_periods','nr_throttled']} for c in ('brk291-web_bff','brk291-logistics','brk291-large')}

if __name__=='__main__':
    pg=sys.argv[1:]==['pg']
    app='brk291-large' if pg else 'brk291-web_bff'
    workers=50 if pg else 25
    tag=docker('inspect','--format','{{index .Config.Labels "com.docker.compose.project"}} {{.HostConfig.NanoCpus}}',app)
    if tag!='brk291 2000000000':
        raise RuntimeError('Проверить проект и исходный лимит CPU')
    auth=json.loads(sys.stdin.readline())
    try:
        for i,cpus in enumerate([2,4,4,2,2,4]):
            docker('update','--cpus',str(cpus),app)
            time.sleep(4)
            before=periods()
            image=docker('inspect','--format','{{.Config.Image}}','brk291-web_bff')
            client=['docker','run','--rm','--pull','never','--network','brk291_default',
                    '--read-only','--cap-drop','ALL','-u','1001:1001','-v',str(Path("bench").resolve())+':/bench:ro',
                    '-w','/bench','-i',image,'python3','-B','-c',
                    f'import json,sys,registry;print(json.dumps(registry.measure(json.loads(sys.stdin.readline()),{workers},20,50)))']
            row=json.loads(subprocess.check_output(client,input=json.dumps(auth)+'\n',text=True))
            after=periods()
            throttle={c:[after[c][k]-values[k] for k in ('nr_throttled','nr_periods')] for c,values in before.items()}
            print(json.dumps(dict(cpus=cpus,run=i+1,quota=throttle,**row)),flush=True)
            if row['errors']:raise SystemExit('Ошибки при контрольном замере')
    finally:
        docker('update','--cpus','2',app)
```

### `bench/finish.py`

```python
import datetime
import json
import statistics
from pathlib import Path
from tempfile import NamedTemporaryFile

if not __debug__:
    raise RuntimeError("Для проверки отчёта запустите Python без оптимизации")
p = Path('results')
r = json.loads((p/'registry-logistics-summary.json').read_text())

def data(name):
    return [json.loads(x) for x in (p/(name+'.jsonl')).read_text().splitlines()]

r['reopen'] = data('warm')
r['cpu_comparison'] = data('check_cpu')
r['postgres_comparison'] = data('check_pg')
quotas = data('quotas')
assert [x['concurrency'] for x in r['api']] == [1, 10, 25, 50] * 3
assert len(r['monitor']) == 12
assert all(x['requests'] and not x['errors'] for x in r['api'])
required = {
    f'{service}/{name}'
    for service in ('web_bff', 'logistics', 'organizations', 'counterparties')
    for name in ('engine_task_processors_tasks_queued', 'postgresql_connections_waiting')
}
for item, row in zip(r['monitor'], r['api']):
    missing = required.difference(item['peaks'])
    if missing:
        raise ValueError(f"Нет метрик за интервал {row['start_utc']}: {sorted(missing)}")
    assert min(item[k] for k in ('cpu_samples', 'pg_samples', 'metric_samples')) > 0
    start = datetime.datetime.fromisoformat(row['start_utc']).timestamp()
    q = [x for x in quotas if start < x['at'] < start + row['seconds']]
    assert len(q) >= 2
    item['cpu_quota_delta'] = {
        name: {k: q[-1][name][k]-q[0][name][k] for k in ('nr_periods', 'nr_throttled')}
        for name in ('web_bff', 'logistics', 'large')
    }
for name in ('browser', 'reopen'):
    assert len(r[name]) == 22
    sample = r[name][2:]
    times = sorted(x['ms'] for x in sample)
    print(name, 'p50, p95', statistics.median(times), times[18],
          'запросов при повторе', sum(x['requests'] for x in sample) if name=='reopen' else '—')
for name in ('cpu_comparison', 'postgres_comparison'):
    assert [x['cpus'] for x in r[name]] == [2, 4, 4, 2, 2, 4]
    assert all(x['requests'] and not x['errors'] for x in r[name])
    for n in (2, 4):
        rows = [x for x in r[name] if x['cpus']==n]
        print(name, n, {k: statistics.median(x[k] for x in rows)
                        for k in ('successful_rps', 'p50_ms', 'p95_ms', 'p99_ms')})
tmp = NamedTemporaryFile(mode='w', encoding='utf-8', dir=p, delete=False)
pending = Path(tmp.name)
try:
    with tmp:
        json.dump(r, tmp, ensure_ascii=False, indent=2)
        tmp.write('\n')
    pending.replace(p/'registry-logistics-results.json')
finally:
    pending.unlink(missing_ok=True)
```
