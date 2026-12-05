"""Общие именованные модели, проверка полей и JSON-преобразования на границе HTTP."""
from dataclasses import replace
from cpp_types import declarations, enums, quoted, json_value, validator


def bind_type(typ, namespace):
    return replace(typ,
                   model_name=f'::{namespace}::{typ.model_name}' if typ.model_name else None,
                   item=bind_type(typ.item, namespace) if typ.item else None,
                   alternatives=tuple(bind_type(t, namespace) for t in typ.alternatives))


def bind_body(body, namespace):
    return replace(body, fields=tuple(replace(f, type=bind_type(f.type, namespace)) for f in body.fields)) if body else None


def bind_operation(op, namespace):
    return replace(op, params=tuple(replace(f, type=bind_type(f.type, namespace)) for f in op.params),
                   body=bind_body(op.body, namespace),
                   responses=tuple(replace(r, body=bind_body(r.body, namespace)) for r in op.responses))


MODEL_INCLUDES = '''#include <openapi/runtime.hpp>
#include <optional>
#include <variant>
#include <new>
#include <userver/formats/json/value_builder.hpp>
#include <userver/formats/json/serialize.hpp>
'''


def model_header(name):
    """Путь заголовка одной модели относительно include/."""
    return 'openapi/models/' + name.replace('::', '/') + '.hpp'


def model_name(name):
    """Имя модели без namespace сервиса: после bind_type имена начинаются с ::<ns>::models::."""
    if name.startswith('::'):
        return name.split('::models::', 1)[1] if '::models::' in name else None
    return name


def type_models(typ):
    names = set()
    if typ.model_name and model_name(typ.model_name):
        names.add(model_name(typ.model_name))
    if typ.item:
        names |= type_models(typ.item)
    for alternative in typ.alternatives:
        names |= type_models(alternative)
    return names


def external_header(model):
    """Заголовок клиента, в котором объявлен тип ::<сервис>::clients::<псевдоним>::models::..."""
    parts = model.external.lstrip(':').split('::')
    if len(parts) < 5 or parts[1] != 'clients' or parts[3] != 'models':
        raise ValueError(f'Unsupported external model type: {model.external}')
    return f'clients/{parts[2]}/client.hpp'


def model_dependencies(model):
    if model.external:
        return set()
    if model.alias:
        return {model.alias}
    if model.body:
        names = set().union(*(type_models(f.type) for f in model.body.fields))
    else:
        names = type_models(model.type)
    return names - {model.name}


def operation_models(op):
    """Модели, на которые прямо ссылается операция; зависимости подключают их заголовки."""
    names = set().union(*(type_models(f.type) for f in op.params))
    for body in [op.body, *(r.body for r in op.responses)]:
        if body:
            if body.model_name and model_name(body.model_name):
                names.add(model_name(body.model_name))
            for f in body.fields:
                names |= type_models(f.type)
    return names


def model_includes(names):
    return ''.join(f'#include <{model_header(name)}>\n' for name in sorted(names))


def render_model(model, namespace):
    from render import struct
    *parts, name = model.name.split('::')
    nested = '::'.join(parts)
    code = f'namespace {nested} {{\n' if nested else ''
    if model.external:
        code += f'using {name} = {model.external};\n'
    elif model.alias:
        code += f'using {name} = ::{namespace}::{model.alias};\n'
    elif model.type.kind == 'union':
        code += render_union(name, bind_type(model.type, namespace))
    elif model.body:
        body = bind_body(model.body, namespace)
        code += struct(name, body.fields, input_metadata=True) + '\n'
        code += f'inline void ValidateModel(const {name}& value) {{\n'
        for f in body.fields:
            access = f'value.{f.name}' + ('.value()' if f.optional else '')
            call = f'Validate_{name}_{f.name}({access});'
            code += f'if (value.{f.name}.has_value()) {{ {call} }}\n' if f.optional else call + '\n'
        code += '}\n'
        code += f'''inline {name} ParseModelJson(const userver::formats::json::Value& json,
    std::type_identity<{name}>) {{
if (!json.IsObject()) throw std::invalid_argument("object");
{name} value;
'''
        if body.strict:
            allowed = ' && '.join(f'it.GetName() != {quoted(f.name)}' for f in body.fields) or 'true'
            code += f'for (auto it = json.begin(); it != json.end(); ++it) if ({allowed}) throw std::invalid_argument("unknown field");\n'
        for index, f in enumerate(body.fields):
            key = quoted(f.name)
            if f.required:
                code += f'if (!json.HasMember({key})) throw std::invalid_argument("missing field");\n'
            assignment = f'value.{f.name}.emplace(broker_codegen::ParseJson<{f.type.cpp}>(json[{key}]))' if f.optional else f'value.{f.name} = broker_codegen::ParseJson<{f.type.cpp}>(json[{key}])'
            code += f'if (json.HasMember({key})) {{ {assignment}; value.MarkProvided({index}); }}\n'
        code += 'ValidateModel(value);\nreturn value;\n}\n'
        code += f'''inline userver::formats::json::Value Serialize(const {name}& value,
    userver::formats::serialize::To<userver::formats::json::Value>) {{
ValidateModel(value);
userver::formats::json::ValueBuilder json(userver::formats::json::Type::kObject);
'''
        for f in body.fields:
            access = f'value.{f.name}' + ('.value()' if f.optional else '')
            assignment = f'json[{quoted(f.name)}] = {json_value(f.type, access)};'
            code += f'if (value.{f.name}.has_value()) {{ {assignment} }}\n' if f.optional else assignment + '\n'
        code += 'return json.ExtractValue();\n}\n'
    elif model.type.enum_name:
        code += enums(replace(model.type, enum_name=name, model_name=None))
    else:
        code += f'using {name} = {bind_type(model.type, namespace).cpp};\n'
    if nested:
        code += f'}}  // namespace {nested}\n'
    return code


def render_models(models, namespace, header=True):
    """Все модели одним блоком: клиенты встраивают модели поставщика в свой заголовок."""
    code = ('#pragma once\n' if header else '') + MODEL_INCLUDES
    code += f'namespace {namespace} {{\n'
    code += ''.join(render_model(model, namespace) for model in models)
    return code + f'}}  // namespace {namespace}\n'


def render_model_headers(models, namespace):
    """Заголовок на каждую модель и общий openapi/models.hpp, который подключает все.

    Сгенерированные view подключают только свои модели, поэтому правка одной схемы
    пересобирает только файлы, которые используют изменённые модели."""
    paths = {}
    for model in models:
        key = model_header(model.name).lower()
        if key in paths:
            raise ValueError(f'Models differ only by case: {paths[key]}, {model.name}')
        paths[key] = model.name
    result = {}
    for model in models:
        code = '#pragma once\n' + MODEL_INCLUDES + model_includes(model_dependencies(model))
        if model.external:
            code += f'#include <{external_header(model)}>\n'
        code += f'namespace {namespace} {{\n' + render_model(model, namespace) + f'}}  // namespace {namespace}\n'
        result['include/' + model_header(model.name)] = code
    result['include/openapi/models.hpp'] = '#pragma once\n' + model_includes(model.name for model in models)
    return result


def render_union(name, typ):
    types = ', '.join(t.cpp for t in typ.alternatives)
    code = ''.join(validator(t, f'{name}_alternative_{i}') for i, t in enumerate(typ.alternatives))
    code += f'struct {name} {{ std::variant<{types}> value; }};\n'
    code += f'inline {name} ParseModelJson(const userver::formats::json::Value& json, std::type_identity<{name}>) {{\n'
    code += f'std::optional<{name}> result; std::size_t matches = 0;\n'
    for index, alternative in enumerate(typ.alternatives):
        code += f'''try {{
 auto item = broker_codegen::ParseJson<{alternative.cpp}>(json);
 Validate_{name}_alternative_{index}(item);
 result.emplace({name}{{std::variant<{types}>{{std::in_place_index<{index}>, std::move(item)}}}});
 ++matches;
}} catch (const std::bad_alloc&) {{ throw; }}
catch (const std::exception&) {{}}
'''
    code += 'if (matches != 1) throw std::invalid_argument("oneOf requires exactly one matching schema");\nreturn std::move(result.value());\n}\n'
    serialization = ''
    for index, alternative in enumerate(typ.alternatives):
        expression = json_value(alternative, f'std::get<{index}>(value.value)')
        serialization += f'case {index}: Validate_{name}_alternative_{index}(std::get<{index}>(value.value)); json = userver::formats::json::ValueBuilder({expression}).ExtractValue(); break;\n'
    code += f'''inline userver::formats::json::Value Serialize(const {name}& value,
 userver::formats::serialize::To<userver::formats::json::Value>) {{
 userver::formats::json::Value json;
 switch (value.value.index()) {{
 {serialization}
 default: throw std::invalid_argument("valueless oneOf");
 }}
 (void)ParseModelJson(json, std::type_identity<{name}>{{}});
 return json;
}}
inline void ValidateModel(const {name}& value) {{
 (void)Serialize(value, userver::formats::serialize::To<userver::formats::json::Value>{{}});
}}
'''
    return code
