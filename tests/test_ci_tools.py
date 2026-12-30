"""Выбор дорогих тестов не должен расширяться из-за изменений интерфейса."""

import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('ci_tools', ROOT / 'scripts/ci-tools.py')
tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tools)
ALL = sorted(path.stem for path in (ROOT / 'tests').glob('test_*.py'))


class SelectionTest(unittest.TestCase):
    def test_frontend_and_documents_do_not_run_generator(self):
        self.assertEqual(
            tools.select(
                ['frontend/web/src/Select.tsx', 'frontend/web/package.json', 'docs/staging.md'], ALL
            ),
            {},
        )

    def test_business_implementation_does_not_run_generator(self):
        self.assertEqual(
            tools.select(
                [
                    'services/counterparties/src/components/dadata.cpp',
                    'services/counterparties/tests/test_registry.py',
                ],
                ALL,
            ),
            {},
        )

    def test_generator_selects_scaffolds_and_cmake(self):
        chosen = tools.select(['scripts/openapi_gen/models.py'], ALL)
        self.assertIn('test_services', chosen)
        self.assertIn('test_cmake', chosen)
        self.assertNotIn('test_staging_network', chosen)

    def test_infrastructure_does_not_run_scaffolds(self):
        chosen = tools.select(['scripts/staging_manifest.py'], ALL)
        self.assertIn('test_deployment', chosen)
        self.assertNotIn('test_services', chosen)

    def test_manifest_checks_integration_without_retesting_generator(self):
        chosen = tools.select(['services/broker/service.yaml'], ALL)
        self.assertNotIn('test_services', chosen)
        self.assertIn('test_local_clients', chosen)
        self.assertIn('test_deployment', chosen)

    def test_business_contract_inputs_do_not_retest_generator(self):
        self.assertEqual(
            tools.select(
                [
                    'services/logistics/docs/components/schemas/models.yaml',
                    'libs/auth/src/verifier.cpp',
                    'services/logistics/CMakeLists.txt',
                    'services/logistics/src/storage/transportations.hpp',
                ],
                ALL,
            ),
            {},
        )

    def test_test_change_runs_itself(self):
        self.assertEqual(set(tools.select(['tests/test_models.py'], ALL)), {'test_models'})

    def test_missing_base_and_unknown_tool_are_safe(self):
        for paths in [None, ['scripts/new_tool.py'], ['.github/workflows/ci.yml']]:
            with self.subTest(paths=paths):
                self.assertEqual(set(tools.select(paths, ALL)), set(ALL))


class RegistryMeasurementSelectionTest(unittest.TestCase):
    source = 'scripts/performance/registry.py'
    module = 'test_performance_registry'
    module_path = 'tests/test_performance_registry.py'

    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        location = patch.object(tools, 'ROOT', root)
        location.start()
        self.addCleanup(location.stop)
        for path in (self.source, self.module_path):
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            (root / path).touch()

    def test_exact_selection_and_mixed_changes(self):
        paths = [self.source, self.module_path, 'docs/performance/registry-logistics.md']
        self.assertEqual(tools.select([self.source], ALL), {self.module: self.source})
        self.assertEqual(tools.select(paths, ALL), {self.module: self.source})
        self.assertEqual(
            tools.select([self.module_path, self.source, 'scripts/check-yaml.py'], ALL),
            {self.module: self.module_path, 'test_yaml_style': 'scripts/check-yaml.py'},
        )

    def test_missing_module_runs_all_remaining_tests(self):
        remaining = [name for name in ALL if name != self.module]
        for path in (self.source, self.module_path):
            with self.subTest(path=path):
                self.assertEqual(set(tools.select([path], remaining)), set(remaining))

    def test_removal_and_rename_fall_back_to_full_suite(self):
        (tools.ROOT / self.source).rename(tools.ROOT / 'scripts/performance/renamed.py')
        for path in (self.source, 'scripts/performance/renamed.py'):
            with self.subTest(path=path):
                self.assertEqual(set(tools.select([path], ALL)), set(ALL))

    def test_unknown_or_shared_change_keeps_full_suite(self):
        for other in ['scripts/performance/next.py', 'scripts/ci-tools.py']:
            with self.subTest(path=other):
                self.assertEqual(set(tools.select([self.source, other], ALL)), set(ALL))
