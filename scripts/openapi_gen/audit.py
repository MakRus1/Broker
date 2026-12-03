"""Проверка описания журнала изменений (libs/audit) в src/**/audit.hpp сервиса."""

import re

ACTION = re.compile(r'\.Action\(\s*"([^"]*)"\s*\)')
ENTITY = re.compile(r'Entity<[^;{]*>\s*\w+\s*\{\s*"([^"]*)"\s*\}')
NAME = re.compile(r'[a-z][a-z0-9_]*')


def check_cpp(service):
    """Сущности и действия журнала (Entity, Entity::Action): имена в формате snake_case,
    действия без повторов. Повтор имени смешал бы в истории записи разных действий."""
    names = set()
    for path in sorted((service / 'src').rglob('audit.hpp')) if (service / 'src').is_dir() else []:
        text = path.read_text()
        for entity in ENTITY.findall(text):
            if not NAME.fullmatch(entity):
                raise ValueError(f'{path}: неверное имя сущности журнала {entity!r}')
        for action in ACTION.findall(text):
            if not NAME.fullmatch(action):
                raise ValueError(f'{path}: неверное имя действия журнала {action!r}')
            if action in names:
                raise ValueError(f'{path}: действие журнала {action} объявлено дважды')
            names.add(action)
    return names
