#!/usr/bin/env node
// Генерирует TS-типы и карту ручек из OpenAPI BFF (docs/api/*.yaml и схемы по $ref).
// Запуск из каталога приложения: node ../shared/api/openapi-types.mjs <bff> <output.ts>
// Спецификация читается из $BROKER_ROOT/services/<bff>/docs/api (по умолчанию корень — ../..).
// Пакет yaml берётся из зависимостей вызывающего приложения.
import { createRequire } from "node:module";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, relative, basename, extname, join } from "node:path";

const require = createRequire(join(process.cwd(), "package.json"));
const YAML = require("yaml");

const args = process.argv.slice(2);
const jsonIndex = args.indexOf("--json");
const jsonOutput = jsonIndex >= 0 ? args.splice(jsonIndex, 2)[1] : undefined;
const schemasIndex = args.indexOf("--schemas");
const schemasOutput =
  schemasIndex >= 0 ? args.splice(schemasIndex, 2)[1] : undefined;
const [service, output] = args;
if (!service || !output) {
  console.error(
    "usage: openapi-types.mjs <bff> <output.ts> [--json <openapi.json>] [--schemas <schemas.ts>]",
  );
  process.exit(2);
}
const root = resolve(
  process.env.BROKER_ROOT ?? "../..",
  "services",
  service,
  "docs/api",
);
const files = new Map();
function load(file) {
  if (!files.has(file)) files.set(file, YAML.parse(readFileSync(file, "utf8")));
  return files.get(file);
}
function pointer(document, path) {
  let value = document;
  for (const part of path.split("/").filter(Boolean)) {
    value = value?.[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  if (value === undefined) throw new Error(`нет ${path}`);
  return value;
}
// Схема-псевдоним ({$ref} без своих полей, например ссылка BFF на схему сервиса)
// не получает своего имени: ссылка ведёт сразу в итоговую схему.
function target(ref, from) {
  const seen = new Set();
  for (;;) {
    const [file, path = ""] = ref.split("#");
    const result = { file: file ? resolve(dirname(from), file) : from, path };
    const value = path ? pointer(load(result.file), path) : undefined;
    const alias =
      value &&
      typeof value === "object" &&
      Object.keys(value).length === 1 &&
      typeof value.$ref === "string";
    if (!alias) return result;
    const key = `${result.file}#${result.path}`;
    if (seen.has(key)) throw new Error(`Циклическая ссылка ${key}`);
    seen.add(key);
    ref = value.$ref;
    from = result.file;
  }
}

// Именованные схемы: ключ — файл и путь внутри него.
const named = new Map(); // key -> { file, path, base }
function keyOf(t) {
  return `${t.file}#${t.path}`;
}
function collect(schema, from) {
  if (Array.isArray(schema))
    return schema.forEach((item) => collect(item, from));
  if (!schema || typeof schema !== "object") return;
  if (typeof schema.$ref === "string") {
    const t = target(schema.$ref, from);
    const key = keyOf(t);
    if (!named.has(key)) {
      named.set(key, { ...t, base: t.path.split("/").filter(Boolean).at(-1) });
      collect(pointer(load(t.file), t.path), t.file);
    }
    return;
  }
  for (const value of Object.values(schema)) collect(value, from);
}

const operations = [];
for (const name of readdirSync(root)
  .filter((n) => [".yaml", ".yml"].includes(extname(n)))
  .sort()) {
  const file = join(root, name);
  const document = load(file);
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    for (const [method, operation] of Object.entries(item)) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      collect(operation, file);
      operations.push({ path, method, operation, file });
    }
  }
}

// Имя типа: последнее звено пути. Одинаковые имена разных схем получают префикс каталога.
const pascal = (text) =>
  text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
// Содержимое схемы с раскрытыми $ref: одинаковый текст с относительными ссылками
// может означать разные схемы, если ссылки ведут в разные файлы.
function canonical(schema, from, stack = []) {
  if (Array.isArray(schema))
    return schema.map((item) => canonical(item, from, stack));
  if (!schema || typeof schema !== "object") return schema;
  if (typeof schema.$ref === "string") {
    const t = target(schema.$ref, from);
    const key = keyOf(t);
    if (stack.includes(key))
      return { $cycle: stack.length - stack.indexOf(key) };
    return canonical(pointer(load(t.file), t.path), t.file, [...stack, key]);
  }
  return Object.fromEntries(
    Object.entries(schema).map(([k, v]) => [k, canonical(v, from, stack)]),
  );
}
const content = (key) =>
  JSON.stringify(
    canonical(
      pointer(load(named.get(key).file), named.get(key).path),
      named.get(key).file,
      [key],
    ),
  );
const byBase = new Map();
for (const [key, entry] of named)
  byBase.set(entry.base, [...(byBase.get(entry.base) ?? []), key]);
const names = new Map();
for (const [base, keys] of byBase) {
  const bodies = new Set(keys.map(content));
  for (const key of keys) {
    const { file } = named.get(key);
    // models.yaml называется по каталогу; корневой каталог схем сервиса — по сервису.
    const folder = basename(dirname(file));
    const owner =
      basename(file, extname(file)) !== "models"
        ? basename(file, extname(file))
        : folder === "schemas"
          ? basename(resolve(dirname(file), "../../.."))
          : folder;
    names.set(
      key,
      keys.length === 1 || bodies.size === 1 ? base : pascal(owner) + base,
    );
  }
}
const duplicate = [...names.values()].find(
  (name, index, all) => all.indexOf(name) !== index,
);
if (
  duplicate &&
  new Set(
    [...names.entries()]
      .filter(([, n]) => n === duplicate)
      .map(([k]) => content(k)),
  ).size > 1
)
  throw new Error(`Не удалось однозначно назвать схему ${duplicate}`);

const literal = (value) => JSON.stringify(value);
const property = (name) =>
  /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : literal(name);
function type(schema, from, indent = "") {
  if (schema.$ref) return names.get(keyOf(target(schema.$ref, from)));
  let result;
  if (schema.oneOf || schema.anyOf)
    result = (schema.oneOf ?? schema.anyOf)
      .map((s) => type(s, from, indent))
      .join(" | ");
  else if (schema.allOf)
    result = schema.allOf.map((s) => type(s, from, indent)).join(" & ");
  else if (schema.enum) result = schema.enum.map(literal).join(" | ");
  else if (schema.type === "string")
    result = schema.format === "date" ? "IsoDate" : "string";
  else if (schema.type === "integer" || schema.type === "number")
    result = "number";
  else if (schema.type === "boolean") result = "boolean";
  else if (schema.type === "array") {
    const item = type(schema.items ?? {}, from, indent);
    result = /[ |&]/.test(item) ? `Array<${item}>` : `${item}[]`;
  } else if (schema.type === "object" || schema.properties) {
    const required = new Set(schema.required ?? []);
    const inner = indent + "  ";
    const fields = Object.entries(schema.properties ?? {}).map(
      ([name, value]) =>
        `${inner}${property(name)}${required.has(name) ? "" : "?"}: ${type(value, from, inner)};`,
    );
    if (schema.additionalProperties === true && !fields.length)
      result = "Record<string, unknown>";
    else if (typeof schema.additionalProperties === "object")
      result = `Record<string, ${type(schema.additionalProperties, from, indent)}>`;
    else
      result = fields.length
        ? `{\n${fields.join("\n")}\n${indent}}`
        : "Record<string, never>";
  } else result = "unknown";
  return schema.nullable ? `${result} | null` : result;
}

const out = [
  `// Сгенерировано frontend/shared/api/openapi-types.mjs из services/${service}/docs/api. Не редактировать.`,
  "/* eslint-disable */",
  "",
  "/** Календарная дата YYYY-MM-DD (format: date). Получается из CalendarDate.toIso(). */",
  "export type IsoDate = string & { readonly __isoDate: true };",
  "",
];
const emitted = new Set();
for (const [key, entry] of [...named].sort(([, a], [, b]) =>
  names.get(keyOf(a)).localeCompare(names.get(keyOf(b))),
)) {
  const name = names.get(key);
  if (emitted.has(name)) continue;
  emitted.add(name);
  const schema = pointer(load(entry.file), entry.path);
  const body = type(schema, entry.file);
  const doc = schema.description
    ? `/** ${String(schema.description).trim().replace(/\*\//g, "*\\/").replace(/\n/g, " ")} */\n`
    : "";
  out.push(
    body.startsWith("{")
      ? `${doc}export interface ${name} ${body}`
      : `${doc}export type ${name} = ${body};`,
    "",
  );
}

const json = (part) => part?.content?.["application/json"]?.schema;
out.push(
  "/** Ручки BFF: путь → метод, тело запроса и ответ 200. */",
  "export interface Operations {",
);
for (const { path, method, operation, file } of operations.sort((a, b) =>
  a.path.localeCompare(b.path),
)) {
  const body = json(operation.requestBody);
  const ok = operation.responses?.["200"] ?? operation.responses?.["201"];
  const response = json(ok);
  const query = (operation.parameters ?? []).filter((p) => p.in === "query");
  const request = body
    ? type(body, file, "    ")
    : query.length
      ? type(
          {
            type: "object",
            required: query.filter((p) => p.required).map((p) => p.name),
            properties: Object.fromEntries(
              query.map((p) => [p.name, p.schema ?? {}]),
            ),
          },
          file,
          "    ",
        )
      : "undefined";
  out.push(
    `  ${literal(path)}: {`,
    `    method: ${literal(method.toUpperCase())};`,
    `    request: ${request};`,
    `    response: ${response ? type(response, file, "    ") : "void"};`,
    "  };",
  );
}
out.push("}", "", "export type ApiPath = keyof Operations;", "");

// --json: та же спецификация одним файлом со схемами в components (для oasdiff).
function bundled(value, from) {
  if (Array.isArray(value)) return value.map((item) => bundled(item, from));
  if (!value || typeof value !== "object") return value;
  if (typeof value.$ref === "string")
    return {
      $ref:
        "#/components/schemas/" + names.get(keyOf(target(value.$ref, from))),
    };
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, bundled(v, from)]),
  );
}
if (jsonOutput) {
  const document = {
    openapi: "3.0.3",
    info: { title: service, version: "1" },
    paths: {},
    components: { schemas: {} },
  };
  for (const { path, method, operation, file } of operations)
    (document.paths[path] ??= {})[method] = bundled(operation, file);
  for (const [key, entry] of named)
    document.components.schemas[names.get(key)] ??= bundled(
      pointer(load(entry.file), entry.path),
      entry.file,
    );
  const sorted = Object.keys(document.components.schemas).sort();
  document.components.schemas = Object.fromEntries(
    sorted.map((name) => [name, document.components.schemas[name]]),
  );
  mkdirSync(dirname(resolve(jsonOutput)), { recursive: true });
  writeFileSync(jsonOutput, JSON.stringify(document, null, 2) + "\n");
}

// --schemas: схемы проверки zod для тел запросов. Формы проверяют по ним черновик
// перед отправкой: правила (обязательность, длина, формат) берутся из контракта.
function zod(schema, from) {
  if (schema.$ref)
    return `z.lazy(() => ${names.get(keyOf(target(schema.$ref, from)))})`;
  let result;
  if (schema.oneOf || schema.anyOf)
    result = `z.union([${(schema.oneOf ?? schema.anyOf).map((s) => zod(s, from)).join(", ")}])`;
  else if (schema.allOf)
    result = schema.allOf
      .map((s) => zod(s, from))
      .reduce((a, b) => `z.intersection(${a}, ${b})`);
  else if (schema.enum)
    result = schema.enum.every((v) => typeof v === "string")
      ? `z.enum(${literal(schema.enum)})`
      : `z.union([${schema.enum.map((v) => `z.literal(${literal(v)})`).join(", ")}])`;
  else if (schema.type === "string") {
    if (schema.format === "date") result = "isoDate";
    else {
      result = "z.string()";
      if (schema.format === "uuid") result += ".regex(uuidPattern)";
      if (schema.minLength !== undefined) result += `.min(${schema.minLength})`;
      if (schema.maxLength !== undefined) result += `.max(${schema.maxLength})`;
      if (schema.pattern) result += `.regex(new RegExp(${literal(schema.pattern)}))`;
    }
  } else if (schema.type === "integer" || schema.type === "number") {
    result = schema.type === "integer" ? "z.number().int()" : "z.number()";
    if (schema.minimum !== undefined)
      result += schema.exclusiveMinimum === true ? `.gt(${schema.minimum})` : `.min(${schema.minimum})`;
    if (schema.maximum !== undefined)
      result += schema.exclusiveMaximum === true ? `.lt(${schema.maximum})` : `.max(${schema.maximum})`;
  } else if (schema.type === "boolean") result = "z.boolean()";
  else if (schema.type === "array") {
    result = `z.array(${zod(schema.items ?? {}, from)})`;
    if (schema.minItems !== undefined) result += `.min(${schema.minItems})`;
    if (schema.maxItems !== undefined) result += `.max(${schema.maxItems})`;
  } else if (schema.type === "object" || schema.properties) {
    const required = new Set(schema.required ?? []);
    const fields = Object.entries(schema.properties ?? {}).map(
      ([name, value]) =>
        `${property(name)}: ${zod(value, from)}${required.has(name) ? "" : ".optional()"}`,
    );
    if (typeof schema.additionalProperties === "object" && !fields.length)
      result = `z.record(z.string(), ${zod(schema.additionalProperties, from)})`;
    else if (!fields.length) result = "z.record(z.string(), z.unknown())";
    // Лишние поля черновика (например, revision) отбрасываются, а не считаются ошибкой.
    else result = `z.object({ ${fields.join(", ")} })`;
  } else result = "z.unknown()";
  return schema.nullable ? `${result}.nullable()` : result;
}
if (schemasOutput) {
  const typesModule =
    "./" + basename(output, extname(output)).replace(/\.d$/, "");
  const lines = [
    `// Сгенерировано frontend/shared/api/openapi-types.mjs из services/${service}/docs/api. Не редактировать.`,
    "/* eslint-disable */",
    'import { z } from "zod";',
    `import type { IsoDate } from "${typesModule}";`,
    "",
    "const uuidPattern = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;",
    "/** Календарная дата YYYY-MM-DD, которая действительно существует. */",
    "const isoDate = z",
    "  .string()",
    "  .regex(/^\\d{4}-\\d{2}-\\d{2}$/)",
    "  .refine((value) => {",
    "    const date = new Date(`${value}T00:00:00Z`);",
    "    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);",
    "  })",
    "  .transform((value) => value as IsoDate);",
    "",
  ];
  const emittedSchemas = new Set();
  for (const [key, entry] of [...named].sort(([, a], [, b]) =>
    names.get(keyOf(a)).localeCompare(names.get(keyOf(b))),
  )) {
    const name = names.get(key);
    if (emittedSchemas.has(name)) continue;
    emittedSchemas.add(name);
    lines.push(
      `const ${name}: z.ZodType = ${zod(pointer(load(entry.file), entry.path), entry.file)};`,
    );
  }
  lines.push(
    "",
    "/** Схемы тел запросов: путь ручки → схема. */",
    "export const requestSchemas = {",
  );
  for (const { path, operation, file } of operations) {
    const body = json(operation.requestBody);
    if (body) lines.push(`  ${literal(path)}: ${zod(body, file)},`);
  }
  lines.push("} satisfies Record<string, z.ZodType>;", "");
  mkdirSync(dirname(resolve(schemasOutput)), { recursive: true });
  writeFileSync(schemasOutput, lines.join("\n"));
}

mkdirSync(dirname(resolve(output)), { recursive: true });
writeFileSync(output, out.join("\n"));
console.log(
  `${relative(process.cwd(), resolve(output))}: ${emitted.size} схем, ${operations.length} ручек`,
);
