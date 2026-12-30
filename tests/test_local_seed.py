"""Инициализация чистого стенда не создает драфты, совпадающие с дефолтами."""
import copy
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools/local'))
from seed import initialize


def defaults():
    result = {}
    for path in sorted((ROOT / 'schemas/configs').glob('*/*.yaml')):
        schema = yaml.safe_load(path.read_text())
        value = schema['default']
        if schema['mode'] == 'conditional':
            value = {'clauses': [], 'default': value}
        result[schema['name']] = value
    return result


class LocalSeedTest(unittest.TestCase):
    def test_clean_database_keeps_defaults_without_publishing(self):
        initial = defaults()
        self.assertTrue(initial)
        admin = Mock()
        admin.current.side_effect = lambda name: {
            'value': copy.deepcopy(initial[name]), 'version': 0,
        }
        admin.publish.side_effect = AssertionError('Драфт без изменений запрещен')
        initialize(admin, initial)
        self.assertEqual(admin.current.call_count, len(initial))
        admin.publish.assert_not_called()

    def test_only_changed_values_are_published_and_repeat_is_noop(self):
        stored = {
            'UNCHANGED': {'value': {'enabled': False}, 'version': 0},
            'CHANGED': {'value': {'timeout': 100}, 'version': 4},
        }
        admin = Mock()
        admin.current.side_effect = lambda name: stored[name]

        def publish(name, value, version, description):
            self.assertEqual(version, stored[name]['version'])
            self.assertNotEqual(value, stored[name]['value'])
            stored[name] = {'value': value, 'version': version + 1}

        admin.publish.side_effect = publish
        values = {'UNCHANGED': {'enabled': False}, 'CHANGED': {'timeout': 200}}
        initialize(admin, values)
        initialize(admin, values)
        admin.publish.assert_called_once_with(
            'CHANGED', {'timeout': 200}, 4, 'Начальные значения локального стенда')

    def test_publication_failure_is_not_silenced(self):
        admin = Mock()
        admin.current.return_value = {'value': {'timeout': 100}, 'version': 0}
        admin.publish.side_effect = RuntimeError('Публикация не выполнена')
        with self.assertRaisesRegex(RuntimeError, 'Публикация не выполнена'):
            initialize(admin, {'CLIENT': {'timeout': 200}})

    def test_empty_postgres_defaults_keep_service_settings(self):
        initial = defaults()
        admin = Mock()
        admin.current.return_value = {'value': None, 'version': 0}
        controls = [
            'POSTGRES_DEFAULT_COMMAND_CONTROL',
            'POSTGRES_HANDLERS_COMMAND_CONTROL',
            'POSTGRES_QUERIES_COMMAND_CONTROL',
        ]
        values = {name: initial[name] for name in controls}
        self.assertEqual(values, dict.fromkeys(controls, {}))
        initialize(admin, values)
        initialize(admin, values)
        admin.publish.assert_not_called()

    def test_explicit_control_and_unrelated_empty_object_are_published(self):
        name = 'POSTGRES_DEFAULT_COMMAND_CONTROL'
        value = {'network_timeout_ms': 750, 'statement_timeout_ms': 375}
        admin = Mock()
        admin.current.return_value = {'value': None, 'version': 0}
        initialize(admin, {name: value, 'OTHER': {}})
        self.assertEqual(
            [request.args[:3] for request in admin.publish.call_args_list],
            [(name, value, 0), ('OTHER', {}, 0)],
        )

    def test_existing_revision_is_untouched(self):
        from unittest.mock import patch
        import seed

        with patch.object(seed.urllib.request, 'urlopen') as status, \
                patch.object(seed, 'ConfigAdmin') as admin:
            status.return_value.__enter__.return_value.read.return_value = b'{"revision": 15}'
            seed.main()
            admin.assert_not_called()
