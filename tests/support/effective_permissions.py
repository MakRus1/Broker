"""Действующие права, как их считает Organizations: право без выданной зависимости не действует.

Моки центрального доступа отдают права после этой проверки, поэтому тесты сервисов видят
тот же результат, что и с настоящим Organizations."""

from functools import cache
from pathlib import Path
import sys


@cache
def requirements():
    root = Path(__file__).resolve().parents[2]
    sys.path.insert(0, str(root / 'scripts'))
    from permission_catalog import load

    catalog = load(root)

    def closure(code, seen=()):
        result = set()
        for dependency in catalog[code]['requires']:
            if dependency not in seen:
                result |= {dependency} | closure(dependency, seen + (code,))
        return result

    return {code: closure(code) for code in catalog}


def effective(permissions):
    """Права из каталога с невыполненными зависимостями отбрасываются; остальные коды
    (служебные и тестовые) остаются как есть."""
    granted = set(permissions)
    known = requirements()
    return [code for code in permissions if known.get(code, set()) <= granted]
