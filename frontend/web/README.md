# Broker Web

## Требования к браузерам

Минимальные поддерживаемые версии пользовательского приложения:

| Браузер               | Минимальная версия |
| --------------------- | ------------------ |
| Chrome                | 111                |
| Edge                  | 111                |
| Firefox               | 125                |
| Safari на macOS и iOS | 16.4               |

Для сокращения имени до инициалов нужен встроенный `Intl.Segmenter` с поддержкой
графем. Приложение использует его без полифила. Для Firefox это повышает минимум
с версии 114, на которую рассчитана сборка Vite, до версии 125.

При обновлении Vite сверяйте [целевые версии сборки](https://vite.dev/config/build-options#build-target)
и [поддержку Intl.Segmenter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter#browser_compatibility).

[Запуск и устройство Broker Web](../../docs/web-ui.md)
