#!/usr/bin/env python3
"""Создание заготовок, проверка без записи или генерация в каталог сборки."""
import auth
import argparse
import json
from pathlib import Path
import sys
import yaml
from model import collect_models, identifier
from models_render import model_header
from documents import Documents, provider_files, read_files, EXTENSIONS
from render import config_block, outputs, view
import features
from features import prepare
from clients import client_outputs, client_specs
import configs
import audit
import permissions
from http_logging import policy as logging_policy

class UniqueLoader(getattr(yaml, "CSafeLoader", yaml.SafeLoader)):
    """Повторяющиеся ключи YAML считаются ошибкой контракта."""


def unique_mapping(loader, node, deep=False):
    pairs = loader.construct_pairs(node, deep=deep)
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Повторяющийся ключ YAML: {key}')
        result[key] = value
    return result


UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, unique_mapping)

class StaleGeneration(ValueError):
    """Входы валидны, но отслеживаемые результаты нужно обновить."""




def shared_schemas(service):
    """Каталог общих схем платформы: schemas/openapi рядом с services/."""
    return service.resolve().parents[1] / 'schemas/openapi'


def specification_files(service, additions=None):
    roots = [service / 'docs/api', service / 'docs/components']
    files = read_files(roots, service / 'docs')
    shared = shared_schemas(service)
    if shared.is_dir():
        files.update(read_files([shared], shared))
    files.update({p: text for p, text in (additions or {}).items()
                  if any(p.is_relative_to(base) for base in roots) and p.suffix in EXTENSIONS})
    return files


def load(service, additions=None, external=True):
    """Операции сервиса. Схема поставщика из clients: становится моделью <псевдоним>::<имя>;
    при external=True это using на тип клиента, иначе (сборка самого клиента) — своя копия."""
    # Клиенты строятся по тем же docs/api поставщика: все ручки сервиса клиентские.
    identifier(service.name)
    files = specification_files(service, additions)
    providers, provided = provider_files(service, UniqueLoader)
    files.update(provided)
    root = service / 'docs'
    documents = Documents(files, root, root / 'components', UniqueLoader, shared_schemas(service),
                          providers, f'{service.name}::clients' if external else None)
    ops = documents.operations(root / 'api')
    if external:
        check_external_models(service, ops)
    return ops


def check_external_models(service, ops):
    """Тип клиента существует, только если схему использует API поставщика."""
    used = {}
    for model in collect_models(ops):
        if model.external:
            alias = model.external.lstrip(':').split('::')[2]
            used.setdefault(alias, set()).add(model.external)
    for alias, provider in client_specs(service, UniqueLoader):
        if alias not in used:
            continue
        prefix = f'::{service.name}::clients::{alias}::models::'
        available = {prefix + model.name for model in collect_models(load(provider, external=False))}
        missing = sorted(used[alias] - available)
        if missing:
            raise ValueError(f'Схемы поставщика {alias} не входят в его API, клиент их не содержит: '
                             + ', '.join(missing))


def static_config(service, ops=None, manifest=None):
    """Полный static_config: ручная часть, HTTP-ручки и компоненты из service.yaml."""
    source = service / 'configs/static_config.yaml'
    config = yaml.load(source.read_text(), Loader=UniqueLoader)
    if not isinstance(config, dict) or not isinstance(config.get('components_manager', {}).get('components'), dict):
        raise ValueError(f'{source}: ожидается components_manager.components')
    manual = config['components_manager']['components']
    path = service / 'service.yaml'
    spec = yaml.load(path.read_text(), Loader=UniqueLoader) if path.exists() else {}
    if ops is None:
        ops = load(service)
    handlers = yaml.safe_load(config_block(ops, logging_policy(spec)) or '{}') or {}
    for name in handlers:
        if name in manual:
            raise ValueError(f'{source}: компонент {name} создаётся по OpenAPI, удалите его из ручной конфигурации')
    generated = features.components(service, UniqueLoader, manual, manifest)
    for name, value in {**handlers, **generated}.items():
        current = manual.get(name)
        manual[name] = {**current, **value} if isinstance(current, dict) else value
    return config


def render_static_config(service, ops=None, manifest=None):
    header = f'# Собрано из services/{service.name}/configs/static_config.yaml, OpenAPI и service.yaml.\n'
    return header + yaml.safe_dump(static_config(service, ops, manifest), sort_keys=False, allow_unicode=True, width=1000)


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_text() != text:
        path.write_text(text)


def output_names(service, ops, manifest):
    """Файлы для Ninja без рендера и форматирования C++. Состав сверяется при сборке."""
    names = {'include/openapi/runtime.hpp', 'include/openapi/handlers.hpp', 'include/openapi/models.hpp'}
    headers = {}
    for model in collect_models(ops):
        path = model_header(model.name)
        if path.lower() in headers:
            raise ValueError(f'Models differ only by case: {headers[path.lower()]}, {model.name}')
        headers[path.lower()] = model.name
        names.add('include/' + path)
    for op in ops:
        for header in ('types', 'requests', 'responses', 'handler'):
            names.add(f'include/views/{op.rel}/{header}.hpp')
        names.add(f'src/views/{op.rel}/handler.cpp')
    if manifest is not None:
        names.update(('include/manifest/components.hpp', 'include/manifest/deps.hpp'))
        names.update(f'include/clients/{alias}/client.hpp' for alias, _ in manifest.clients)
        if manifest.config_enabled:
            names.add('include/configs/keys.hpp')
    elif configs.selected(service, UniqueLoader)[2]:
        names.add('include/configs/keys.hpp')
    if (service / 'configs/static_config.yaml').is_file():
        names.add('static_config.yaml')
    return names


def list_outputs(service):
    ops = load(service)
    manifest = features.analyze(service, UniqueLoader)
    # Поставщики остаются входами проверки, даже когда имя клиента не меняется.
    if manifest is not None:
        for _, provider in manifest.clients:
            load(provider, external=False)
    names = output_names(service, ops, manifest)
    names.update(permissions.outputs(service, UniqueLoader))
    return sorted(names)


def run(service, check=False, output=None):
    features_manifest = features.analyze(service, UniqueLoader)
    feature_files = prepare(service, UniqueLoader, features_manifest)
    feature_files.update(configs.auto_files(service, UniqueLoader))
    stale = [str(path) for path, content in feature_files.items()
             if not path.exists() or path.read_text() != content]
    if check or output is not None:
        if stale:
            raise StaleGeneration('Обвязка service.yaml устарела; выполните make gen: ' + ', '.join(stale))
    ops = load(service, feature_files)
    manifest = service / 'service.yaml'
    spec = yaml.load(manifest.read_text(), Loader=UniqueLoader) if manifest.exists() else {}
    auth.validate(spec, ops)
    audit.check_cpp(service)
    dependencies = {op.rel for op in ops if (service / 'src/deps.hpp').exists()}
    if check:
        static_config(service, ops, features_manifest)
        errors = []
        for op in ops:
            for name in ('view.hpp', 'view.cpp'):
                if not (service / 'src/views' / op.rel / name).is_file():
                    errors.append(f'Missing src/views/{op.rel}/{name}; run make gen')
        if errors:
            raise StaleGeneration('\n'.join(errors))
        return
    if output is not None:
        generated_clients = client_outputs(service, UniqueLoader, lambda provider: load(provider, external=False))
        generated_clients.update(configs.outputs(service, UniqueLoader))
        permission_files = permissions.outputs(service, UniqueLoader)
        generated_clients.update(permission_files)
        generated = outputs(service.name, ops, dependencies, logging_policy(spec))
        generated.update(generated_clients)
        generated.update(features.build_outputs(service, UniqueLoader, features_manifest))
        if (service / 'configs/static_config.yaml').is_file():
            generated['static_config.yaml'] = render_static_config(service, ops, features_manifest)
        expected = output_names(service, ops, features_manifest) | permission_files.keys()
        if expected != generated.keys():
            raise ValueError(f'Расхождение с --list-outputs: {sorted(expected ^ generated.keys())}')
        # Удаляем только файлы, ранее созданные этим генератором.
        manifest = output / 'manifest.json'
        previous = json.loads(manifest.read_text()) if manifest.exists() else []
        for name in set(previous) - set(generated):
            target = (output / name).resolve()
            if not target.is_relative_to(output.resolve()):
                raise ValueError('Invalid generated manifest path')
            target.unlink(missing_ok=True)
        for name, text in generated.items():
            write(output / name, text)
        write(manifest, json.dumps(sorted(generated), indent=2) + '\n')
        return
    planned = dict(feature_files)
    for op in ops:
        header, source = view(service.name, op, op.rel in dependencies)
        for name, content in [('view.hpp', header), ('view.cpp', source)]:
            path = service / 'src/views' / op.rel / name
            if not path.exists() and path not in planned:
                planned[path] = content
    changed = {path: content for path, content in planned.items()
               if not path.exists() or path.read_text() != content}
    for path in changed:
        if not path.resolve().is_relative_to(service.resolve()) and path not in configs.auto_files(service, UniqueLoader):
            raise ValueError(f'Выход за каталог сервиса запрещен: {path}')
    before = {path: path.read_bytes() if path.exists() else None for path in changed}
    try:
        for path, content in changed.items():
            write(path, content)
    except BaseException:
        for path, content in before.items():
            if content is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(content)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--service-dir', type=Path, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--output-dir', type=Path)
    mode.add_argument('--list-outputs', action='store_true')
    mode.add_argument('--cmake', action='store_true')
    args = parser.parse_args()
    try:
        service = args.service_dir.resolve()
        if args.output_dir and (args.output_dir.resolve() == service or args.output_dir.resolve().is_relative_to(service)):
            raise ValueError('Build output must be outside the service source directory')
        if args.cmake:
            print(features.cmake(service, UniqueLoader), end='')
        elif args.list_outputs:
            print('\n'.join(list_outputs(service)))
        else:
            run(service, args.check, args.output_dir)
    except (ValueError, OSError, KeyError, TypeError, yaml.YAMLError) as exc:
        parser.exit(1, f'{args.service_dir}: {exc}\n')


if __name__ == '__main__':
    main()
