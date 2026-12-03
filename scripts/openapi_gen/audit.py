"""Типизированные действия журнала изменений (libs/audit) из секции audit в service.yaml."""

import json
import re


def section(spec):
    """Проверить секцию audit: сущность → модель снимка и список действий."""
    value = spec.get('audit', {})
    if not isinstance(value, dict):
        raise ValueError('service.yaml: audit — таблица сущность: {model, actions}')
    if value and 'audit' not in spec.get('libraries', []):
        raise ValueError('service.yaml: секция audit требует libraries: audit')
    names = set()
    for entity, item in value.items():
        if not isinstance(entity, str) or not re.fullmatch(r'[a-z][a-z0-9_]*', entity):
            raise ValueError(f'service.yaml: неверное имя сущности audit {entity}')
        if not isinstance(item, dict) or not {'model', 'actions'} <= set(item) or set(item) - {'model', 'actions', 'history'}:
            raise ValueError(f'service.yaml: audit.{entity} требует model и actions, допускает history')
        if not isinstance(item['model'], str) or not re.fullmatch(r'[A-Z][A-Za-z0-9]*', item['model']):
            raise ValueError(f'service.yaml: audit.{entity}.model — имя модели OpenAPI')
        actions = item['actions']
        if not isinstance(actions, list) or not actions:
            raise ValueError(f'service.yaml: audit.{entity}.actions — непустой список')
        for action in actions:
            if not isinstance(action, str) or not re.fullmatch(r'[a-z][a-z0-9_]*', action):
                raise ValueError(f'service.yaml: неверное действие audit.{entity}: {action}')
            if action in names:
                raise ValueError(f'service.yaml: действие {action} объявлено дважды')
            names.add(action)
    histories = set()
    for entity, item in value.items():
        for name, history in histories_of(entity, item).items():
            if not re.fullmatch(r'[a-z][a-z0-9_]*', str(name)) or name in histories:
                raise ValueError(f'service.yaml: неверное или повторное имя истории {name}')
            histories.add(name)
            if not isinstance(history, list) or not history or len(set(history)) != len(history) or set(history) - names:
                raise ValueError(f'service.yaml: audit.{entity}.history — непустой список действий сервиса')
    return value


ACTION = re.compile(r'\.Action\(\s*"([^"]*)"\s*\)')
ENTITY = re.compile(r'Entity<[^;{]*>\s*\w+\s*\{\s*"([^"]*)"\s*\}')


def check_cpp(service, spec):
    """Действия журнала, описанные на C++ (Entity::Action в src/**/audit.hpp): имена
    в формате snake_case и без повторов, в том числе с секцией audit в service.yaml.
    Повтор имени смешал бы в истории записи разных действий."""
    names = {action for item in section(spec).values() for action in item['actions']}
    for path in sorted((service / 'src').rglob('audit.hpp')) if (service / 'src').is_dir() else []:
        text = path.read_text()
        for entity in ENTITY.findall(text):
            if not re.fullmatch(r'[a-z][a-z0-9_]*', entity):
                raise ValueError(f'{path}: неверное имя сущности журнала {entity!r}')
        for action in ACTION.findall(text):
            if not re.fullmatch(r'[a-z][a-z0-9_]*', action):
                raise ValueError(f'{path}: неверное имя действия журнала {action!r}')
            if action in names:
                raise ValueError(f'{path}: действие журнала {action} объявлено дважды')
            names.add(action)
    return names


def histories_of(entity, item):
    """Истории сущности: имя → действия. history — список (история с именем сущности) или
    таблица имя: список; по умолчанию все действия сущности. Действия других сущностей в
    списке добавляют их записи, связанные с этой сущностью."""
    history = item.get('history', item['actions'])
    return history if isinstance(history, dict) else {entity: history}


def outputs(service, loader):
    import yaml

    manifest = service / 'service.yaml'
    spec = yaml.load(manifest.read_text(), Loader=loader) if manifest.exists() else {}
    entities = section(spec)
    if not entities:
        return {}
    lines = [
        '#pragma once',
        '#include <openapi/models.hpp>',
        '#include <platform/audit/audit.hpp>',
        '',
        f'namespace {service.name}::audit {{',
    ]
    def camel(value):
        return ''.join(part.capitalize() for part in value.split('_'))

    for entity, item in entities.items():
        model = f'models::{item["model"]}'
        for name, history in histories_of(entity, item).items():
            lines.append(
                f'inline constexpr platform::audit::History<{model}, {len(history)}> k{camel(name)}History'
                f'{{{json.dumps(entity)}, {{' + ', '.join(json.dumps(action) for action in history) + '}};'
            )
        for action in item['actions']:
            lines.append(
                f'inline constexpr platform::audit::Action<{model}> k{camel(action)}'
                f'{{{json.dumps(entity)}, {json.dumps(action)}}};'
            )
    lines.append(f'}}  // namespace {service.name}::audit')
    return {'include/audit/actions.hpp': '\n'.join(lines) + '\n'}
