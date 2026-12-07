#!/usr/bin/env node
// Генерирует тип PermissionCode из каталогов прав services/*/permissions.yaml.
// Запуск из каталога приложения: node ../shared/api/permission-codes.mjs <scope> <output.ts>
// scope — organization для web, platform для admin. Корень — $BROKER_ROOT (по умолчанию ../..).
// Пакет yaml берётся из зависимостей вызывающего приложения.
import { createRequire } from "node:module";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

const require = createRequire(join(process.cwd(), "package.json"));
const YAML = require("yaml");

const [scope, output] = process.argv.slice(2);
if (!["organization", "platform"].includes(scope) || !output) {
  console.error(
    "usage: permission-codes.mjs <organization|platform> <output.ts>",
  );
  process.exit(2);
}
const services = resolve(process.env.BROKER_ROOT ?? "../..", "services");
const codes = [];
for (const service of readdirSync(services).sort()) {
  const file = join(services, service, "permissions.yaml");
  if (!existsSync(file)) continue;
  for (const [code, value] of Object.entries(
    YAML.parse(readFileSync(file, "utf8")) ?? {},
  )) {
    if (value?.scope === scope) codes.push(code);
  }
}
codes.sort();
const union = codes.length
  ? codes.map((code) => `  | ${JSON.stringify(code)}`).join("\n")
  : "  never";
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  "// Сгенерировано из services/*/permissions.yaml, не редактировать.\n" +
    `export type PermissionCode =\n${union};\n`,
);
