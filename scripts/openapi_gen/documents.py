"""Локальные OpenAPI-документы и ссылки на общие схемы без сетевого доступа."""
from copy import deepcopy
from pathlib import Path
from urllib.parse import unquote, urlsplit

import yaml
from model import identifier, parse_spec, validate_operations

EXTENSIONS = {'.yaml', '.yml', '.json'}


def read_files(roots, boundary):
    boundary = boundary.resolve()
    result = {}
    for root in roots:
        for path in sorted(root.rglob('*')):
            if path.suffix not in EXTENSIONS:
                continue
            if not path.resolve().is_relative_to(boundary):
                raise ValueError(f'Файл выходит за каталог контрактов: {path}')
            result[path] = path.read_text()
    return result


class Documents:
    def __init__(self, files, root, components, loader, shared=None):
        self.root = root.resolve()
        self.components = components.resolve()
        # Общие схемы платформы (schemas/openapi): на них ссылаются сервисы и BFF.
        self.shared = shared.resolve() if shared is not None else None
        self.files = {}
        self.cache = {}
        self.loader = loader
        for path, text in files.items():
            path = path.resolve()
            if not path.is_relative_to(self.root) and not self.is_shared(path):
                raise ValueError(f'Файл выходит за каталог контрактов: {path}')
            self.files[path] = text

    def is_shared(self, path):
        return self.shared is not None and path.is_relative_to(self.shared)

    def document(self, path):
        path = path.resolve()
        if path not in self.files:
            raise ValueError(f'Файл контракта не найден: {path}')
        if path not in self.cache:
            value = yaml.load(self.files[path], Loader=self.loader)
            if not isinstance(value, dict):
                raise ValueError(f'{path}: ожидался YAML/JSON-объект')
            self.cache[path] = value
        return self.cache[path]

    def target(self, origin, ref):
        if not isinstance(ref, str) or '\\' in ref:
            raise ValueError(f'Неверная ссылка: {ref!r}')
        uri = urlsplit(ref)
        # platform:history.yaml#/HistoryEvent — общая схема платформы из schemas/openapi.
        platform = uri.scheme == 'platform' and self.shared is not None
        if (uri.scheme and not platform) or uri.netloc or uri.query or uri.path.startswith('/'):
            raise ValueError(f'Разрешены только локальные относительные ссылки и platform:имя.yaml: {ref}')
        if platform:
            target = (self.shared / unquote(uri.path)).resolve()
        else:
            target = (origin.parent / unquote(uri.path)).resolve() if uri.path else origin.resolve()
        if not target.is_relative_to(self.root) and not self.is_shared(target):
            raise ValueError(f'Ссылка выходит за каталог контрактов: {ref}')
        if target != origin.resolve() and not target.is_relative_to(self.components) and not self.is_shared(target):
            raise ValueError(f'Общие схемы между файлами нужно вынести в docs/components: {ref}')
        pointer = unquote(uri.fragment)
        if not pointer.startswith('/'):
            raise ValueError(f'Ссылка должна содержать JSON Pointer на именованную схему: {ref}')
        tokens = [part.replace('~1', '/').replace('~0', '~') for part in pointer[1:].split('/')]
        identifier(tokens[-1])
        value = self.document(target)
        for token in tokens:
            if not isinstance(value, dict) or token not in value:
                raise ValueError(f'Не найдена схема {target}#{pointer}')
            value = value[token]
        if not isinstance(value, dict):
            raise ValueError(f'Ожидалась схема-объект: {target}#{pointer}')
        return target, pointer, tokens[-1], value

    def bundle(self, path, data=None, model_refs=None):
        path = path.resolve()
        data = deepcopy(self.document(path) if data is None else data)
        models, owners, imported = {}, {}, {}

        def qualified_name(target, name):
            schema_root = self.components / 'schemas'
            parts = target.relative_to(schema_root).parent.parts if target.is_relative_to(schema_root) else ()
            for part in parts:
                identifier(part)
            return '::'.join((*parts, name))

        def ensure(origin, ref):
            target, pointer, name, schema = self.target(origin, ref)
            # Локальный Foo: {$ref: 'file.yaml#/Foo'} не создает alias Foo -> Foo.
            aliases = set()
            while set(schema) == {'$ref'}:
                next_target = self.target(target, schema['$ref'])
                if qualified_name(next_target[0], next_target[2]) != qualified_name(target, name):
                    break
                key = (target, pointer)
                if key in aliases:
                    raise ValueError(f'Recursive schema reference: {target}#{pointer}')
                aliases.add(key)
                target, pointer, name, schema = next_target
            name = qualified_name(target, name)
            key = (target, pointer)
            if key in imported:
                return {'$ref': '#/components/schemas/' + name}
            imported[key] = name
            if name in models:
                if models[name] is None or models[name] != walk(schema, target):
                    raise ValueError(f'Conflicting components.schemas model: {name} ({owners[name]}, {target})')
            else:
                owners[name] = target
                models[name] = None
                models[name] = walk(schema, target)
            return {'$ref': '#/components/schemas/' + name}

        def walk(value, origin):
            if isinstance(value, list):
                return [walk(item, origin) for item in value]
            if not isinstance(value, dict):
                return value
            if '$ref' in value:
                if set(value) != {'$ref'}:
                    raise ValueError('У $ref не должно быть соседних свойств')
                return ensure(origin, value['$ref'])
            return {key: walk(item, origin) for key, item in value.items()}

        components = data.get('components', {})
        if not isinstance(components, dict) or not isinstance(components.get('schemas', {}), dict):
            raise ValueError(f'{path}: components и components.schemas должны быть объектами')
        original = components.get('schemas', {})
        for name in original:
            ensure(path, '#/components/schemas/' + name)
        for ref in (model_refs or {}).values():
            ensure(path, ref)
        # Остальные секции components сохраняются: парсер явно отклонит неподдерживаемые.
        if 'components' in data:
            data['components'].pop('schemas', None)
        data = walk(data, path)
        if models or 'components' in data:
            data.setdefault('components', {})['schemas'] = models
        return data

    def validate_components(self):
        for path in sorted(self.files):
            if not path.is_relative_to(self.components) and not self.is_shared(path):
                continue
            data = self.document(path)
            if not isinstance(data, dict):
                raise ValueError(f'{path}: ожидается набор именованных схем')
            for name in data:
                identifier(name)
            bundled = self.bundle(path, {'openapi': '3.0.3', 'paths': {}},
                                  {name: '#/' + name for name in data})
            parse_spec(bundled)

    def operations(self, api):
        self.validate_components()
        result = []
        for path in sorted(self.files):
            if path.is_relative_to(api.resolve()) and not path.is_relative_to(self.components):
                try:
                    result.extend(parse_spec(self.bundle(path)))
                except (ValueError, KeyError, TypeError, yaml.YAMLError) as error:
                    raise ValueError(f'{path}: {error}') from error
        validate_operations(result)
        return sorted(result, key=lambda op: op.rel)
