"""Каталог прав для изолированной БД testsuite, не для деплоя."""


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def catalog_sql(entries):
    """Вставляет каталог всех сервисов, как после их деплоя."""
    rows = [
        '('
        + ','.join(
            [
                literal(code),
                literal(value['owner']),
                literal(value['name']),
                literal(value['group']),
                literal(value['scope']),
                'ARRAY[' + ','.join(literal(item) for item in value['requires']) + ']::TEXT[]',
            ]
        )
        + ')'
        for code, value in sorted(entries.items())
    ]
    return (
        'INSERT INTO permissions(code,owner,name,group_name,scope,requires) VALUES '
        + ','.join(rows)
        + ';'
    )
