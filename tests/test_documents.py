"""Файловые ссылки, перенос зависимостей и неизменность исходников OpenAPI."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/openapi_gen'))
from generate import load, run, specification_files


def response(ref):
    return {'get': {'responses': {'200': {'description': 'Успех',
            'content': {'application/json': {'schema': {'$ref': ref}}}}}}}


class DocumentsTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.service = self.root / 'services/example'
        self.api = self.service / 'docs/api'
        self.components = self.service / 'docs/components/schemas'
        self.components.mkdir(parents=True)
        (self.api / 'foo/bar').mkdir(parents=True)
        self.source = self.api / 'foo/bar/show.yaml'
        self.write(self.components / 'child.yaml', {'Child': {
            'type': 'object', 'additionalProperties': False,
            'required': ['name'], 'properties': {'name': {'type': 'string', 'minLength': 1}}}})
        self.write(self.components / 'envelope.yaml', {'Envelope': {
            'type': 'object', 'properties': {'child': {'$ref': 'child.yaml#/Child'}},
            'required': ['child'], 'additionalProperties': False}})
        self.data = {'openapi': '3.0.3', 'paths': {
            '/foo/bar/show': response('../../../components/schemas/envelope.yaml#/Envelope')}}
        self.write(self.source, self.data)

    def write(self, path, data):
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))

    def test_directory_namespaces_survive_cross_references(self):
        for group in ('shipments', 'transportations'):
            directory = self.components / group
            directory.mkdir()
            self.write(directory / 'models.yaml', {
                'State': {'type': 'string', 'enum': ['ready', 'done'], 'default': 'ready'},
                'Item': {'type': 'object', 'properties': {
                    'state': {'$ref': '#/State'},
                    'kind': {'type': 'string', 'enum': ['one', 'two'], 'default': 'one'},
                }},
                'Alias': {'$ref': '#/Item'},
            })
        self.data['paths']['/shipments'] = response(
            '../../../components/schemas/shipments/models.yaml#/Alias')
        self.data['paths']['/transportations'] = response(
            '../../../components/schemas/transportations/models.yaml#/Item')
        self.write(self.source, self.data)
        operations = load(self.service)
        from render import outputs
        generated = outputs('example', operations, set())
        header = ''.join(text for name, text in sorted(generated.items()) if name.startswith('include/openapi/models/'))
        for group in ('shipments', 'transportations'):
            self.assertIn(f'namespace {group} {{', header)
            self.assertIn(f'::example::models::{group}::State', header)
        self.assertIn('using Alias = ::example::models::shipments::Item;', header)
        self.assertIn('enum class Item_kind', header)

    def test_shared_platform_schemas(self):
        shared = self.root / 'schemas/openapi'
        shared.mkdir(parents=True)
        self.write(shared / 'history.yaml', {
            'HistoryEvent': {'type': 'object', 'additionalProperties': False,
                             'properties': {'change': {'$ref': '#/HistoryChange'}}},
            'HistoryChange': {'type': 'object', 'additionalProperties': False,
                              'properties': {'field': {'type': 'string'}}}})
        self.data['paths']['/history'] = response(
            '../../../../../../schemas/openapi/history.yaml#/HistoryEvent')
        self.write(self.source, self.data)
        operations = load(self.service)
        history = next(op for op in operations if op.path == '/history')
        self.assertLessEqual({'HistoryEvent', 'HistoryChange'}, {model.name for model in history.models})
        self.assertIn(shared / 'history.yaml', specification_files(self.service))
        # Вне общего каталога и docs/components ссылки по-прежнему запрещены.
        outside = self.root / 'schemas/other.yaml'
        self.write(outside, {'Other': {'type': 'string'}})
        self.data['paths']['/history'] = response('../../../../../../schemas/other.yaml#/Other')
        self.write(self.source, self.data)
        with self.assertRaisesRegex(ValueError, 'выходит за каталог'):
            load(self.service)

    def test_external_schemas_are_client_inputs(self):
        operation, = load(self.service)
        self.assertEqual({model.name for model in operation.models}, {'Envelope', 'Child'})
        files = specification_files(self.service)
        self.assertIn(self.source, files)
        self.assertIn(self.components / 'child.yaml', files)

    def test_codegen_tracks_components_without_mutating_sources(self):
        (self.service / 'configs').mkdir()
        (self.service / 'configs/static_config.yaml').write_text(
            'components_manager:\n    components: {}\n')
        run(self.service)
        def snapshot():
            return {p: p.read_bytes() for p in self.service.rglob('*') if p.is_file()}
        before = snapshot()
        run(self.service, check=True)
        output = self.root / 'generated'
        run(self.service, output=output)
        generated = {p: p.read_bytes() for p in output.rglob('*') if p.is_file()}
        run(self.service, output=output)
        self.assertEqual(generated, {p: p.read_bytes() for p in output.rglob('*') if p.is_file()})
        self.assertEqual(snapshot(), before)
        # Правка компонента меняет сгенерированный C++, но не файлы в репозитории.
        child = self.components / 'child.yaml'
        child.write_text(child.read_text().replace('minLength: 1', 'minLength: 2'))
        before = snapshot()
        run(self.service, check=True)
        run(self.service, output=output)
        self.assertNotEqual(generated, {p: p.read_bytes() for p in output.rglob('*') if p.is_file()})
        self.assertEqual(snapshot(), before)

    def test_same_name_alias_to_external_schema(self):
        self.data['components'] = {'schemas': {'Envelope': {
            '$ref': '../../../components/schemas/envelope.yaml#/Envelope'}}}
        self.data['paths']['/foo/bar/show'] = response('#/components/schemas/Envelope')
        self.write(self.source, self.data)
        operation, = load(self.service)
        envelope = next(model for model in operation.models if model.name == 'Envelope')
        self.assertIsNotNone(envelope.body)
        self.assertIsNone(envelope.alias)

    def test_invalid_references_are_rejected(self):
        for reference in [
            'https://example.org/spec.yaml#/Envelope',
            'file:///etc/passwd#/Envelope',
            '../../../../private.yaml#/Envelope',
            '../../../components/schemas/missing.yaml#/Missing',
            '../../../components/schemas/child.yaml#/Missing',
            '../../../components/schemas/child.yaml',
            '/absolute.yaml#/Envelope',
        ]:
            with self.subTest(reference=reference):
                self.data['paths']['/foo/bar/show'] = response(reference)
                self.write(self.source, self.data)
                with self.assertRaises(ValueError):
                    load(self.service)

    def test_cycles_conflicts_and_unused_invalid_components(self):
        child = self.components / 'child.yaml'
        for data in [
            {'Child': {'$ref': 'envelope.yaml#/Envelope'}},
            {'Child': {'$ref': '#/Child'}},
            {'Child': {'type': 'unknown'}},
        ]:
            with self.subTest(data=data):
                self.write(child, data)
                with self.assertRaises(ValueError):
                    load(self.service)
        self.write(child, {'Child': {'type': 'string'}})
        self.write(self.components / 'unused.yaml', {'Unused': {'type': 'unknown'}})
        with self.assertRaises(ValueError):
            load(self.service)
        (self.components / 'unused.yaml').unlink()
        self.data['components'] = {'schemas': {'Child': {'type': 'integer'}}}
        self.write(self.source, self.data)
        with self.assertRaisesRegex(ValueError, 'Conflicting'):
            load(self.service)

    def test_symlink_escape_is_rejected(self):
        outside = self.root / 'private.yaml'
        outside.write_text('Private: {type: string}')
        (self.components / 'escape.yaml').symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'выходит за каталог'):
            load(self.service)

    def test_invalid_document_shape_has_clear_error(self):
        for content in ['[]', 'null', 'components: []', 'components: {schemas: []}']:
            with self.subTest(content=content):
                self.source.write_text(content)
                with self.assertRaises(ValueError):
                    load(self.service)


class ProviderSchemasTest(unittest.TestCase):
    """BFF ссылается на схемы поставщика из clients: модель — using на тип клиента."""

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        import clients
        patcher = patch.object(clients, 'ROOT', self.root)
        patcher.start()
        self.addCleanup(patcher.stop)
        shared = self.root / 'schemas/openapi'
        shared.mkdir(parents=True)
        self.write(shared / 'common.yaml', {'Money': {
            'type': 'object', 'additionalProperties': False,
            'required': ['amount'], 'properties': {'amount': {'type': 'integer'}}}})
        provider = self.root / 'services/logistics'
        self.write(provider / 'docs/components/schemas/models.yaml', {
            'Shipment': {'type': 'object', 'additionalProperties': False,
                         'required': ['status', 'segment'],
                         'properties': {
                             'status': {'type': 'string', 'enum': ['new', 'done']},
                             'segment': {'$ref': '#/Segment'},
                             'cost': {'$ref': '../../../../../schemas/openapi/common.yaml#/Money'}}},
            'Segment': {'type': 'object', 'additionalProperties': False,
                        'properties': {'name': {'type': 'string'},
                                       'tags': {'type': 'array', 'items': {
                                           'type': 'string', 'enum': ['a', 'b']}},
                                       'place': {'$ref': '#/Place'},
                                       'extra': {'$ref': '#/Extended'}}},
            'Port': {'type': 'object', 'additionalProperties': False, 'required': ['kind'],
                     'properties': {'kind': {'type': 'string', 'enum': ['port']}}},
            'Airport': {'type': 'object', 'additionalProperties': False, 'required': ['kind'],
                        'properties': {'kind': {'type': 'string', 'enum': ['airport']}}},
            'Place': {'oneOf': [{'$ref': '#/Port'}, {'$ref': '#/Airport'}]},
            'Base': {'type': 'object', 'properties': {'id': {'type': 'string'}}},
            'Extended': {'allOf': [{'$ref': '#/Base'},
                                   {'type': 'object', 'properties': {'note': {'type': 'string'}}}]},
            'Unused': {'type': 'object', 'properties': {'name': {'type': 'string'}}}})
        self.write(provider / 'docs/api/shipments.yaml', {'openapi': '3.0.3', 'paths': {
            '/shipments/get': response('../components/schemas/models.yaml#/Shipment')}})
        self.service = self.root / 'services/example'
        self.write(self.service / 'service.yaml', {'version': 1, 'clients': {
            'logistics': {'service': 'logistics', 'transport': 'http'}}})
        self.schemas = self.service / 'docs/components/schemas/shipments/models.yaml'
        self.provider_ref = '../../../../../logistics/docs/components/schemas/models.yaml#/'
        self.write(self.schemas, {'Shipment': {'$ref': self.provider_ref + 'Shipment'}})
        self.write(self.service / 'docs/api/shipments.yaml', {'openapi': '3.0.3', 'paths': {
            '/shipments/get': response('../components/schemas/shipments/models.yaml#/Shipment')}})

    def write(self, path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(yaml.safe_dump(data, allow_unicode=True, sort_keys=False))

    def test_provider_schema_becomes_client_type(self):
        from render import outputs
        operations = load(self.service)
        generated = outputs('example', operations, set())
        header = generated['include/openapi/models/logistics/Shipment.hpp']
        self.assertIn('using Shipment = ::example::clients::logistics::models::Shipment;', header)
        self.assertIn('#include <clients/logistics/client.hpp>', header)
        self.assertNotIn('struct Shipment', header)
        # Вложенные схемы, встроенные перечисления и общие схемы поставщика — тоже типы клиента.
        self.assertIn('using Segment = ::example::clients::logistics::models::Segment;',
                      generated['include/openapi/models/logistics/Segment.hpp'])
        self.assertIn('using Shipment_status = ::example::clients::logistics::models::Shipment_status;',
                      generated['include/openapi/models/logistics/Shipment_status.hpp'])
        self.assertIn('using Money = ::example::clients::logistics::models::Money;',
                      generated['include/openapi/models/logistics/Money.hpp'])
        for name in ('Place', 'Port', 'Airport', 'Extended', 'Segment_tags_item'):
            self.assertIn(f'using {name} = ::example::clients::logistics::models::{name};',
                          generated[f'include/openapi/models/logistics/{name}.hpp'])
        self.assertIn('using Shipment = ::example::models::logistics::Shipment;',
                      generated['include/openapi/models/shipments/Shipment.hpp'])
        # Сам клиент по-прежнему объявляет полные типы поставщика.
        from clients import client_outputs
        from generate import UniqueLoader
        client = client_outputs(self.service, UniqueLoader, lambda provider: load(provider, external=False))
        client = client['include/clients/logistics/client.hpp']
        self.assertIn('struct Shipment : ', client)
        # У каждого using из BFF есть тип в клиенте.
        for path, text in generated.items():
            if path.startswith('include/openapi/models/logistics/'):
                external = text.split('::example::clients::logistics::models::')[1].split(';')[0]
                self.assertRegex(client, rf'(struct|enum class|using) {external}\b')

    def test_schema_outside_provider_api_is_rejected(self):
        self.write(self.schemas, {'Shipment': {'$ref': self.provider_ref + 'Unused'}})
        with self.assertRaisesRegex(ValueError, 'не входят в его API'):
            load(self.service)

    def test_only_client_providers_are_reachable(self):
        self.write(self.service / 'service.yaml', {'version': 1})
        with self.assertRaisesRegex(ValueError, 'выходит за каталог'):
            load(self.service)
