"""Ранний отказ ограничителя userver происходит до вызова обработчика."""

import pytest
import yaml


@pytest.mark.parametrize(
    ("filename", "operation", "success_schema"),
    [
        ("transportations.yaml", "list", "../components/schemas/operations.yaml#/TransportationListResult"),
        ("registry_transportations.yaml", "filter-values", "../../../../schemas/openapi/registry.yaml#/RegistryFilterValues"),
    ],
)
def test_transportation_rate_limit_contract(service_source_dir, filename, operation, success_schema):
    path = service_source_dir / "docs" / "api" / filename
    paths = yaml.safe_load(path.read_text(encoding="utf-8"))["paths"]
    endpoint = f"/api/v1/transportations/{operation}"
    assert {
        (url, method)
        for url, methods in paths.items()
        for method, spec in methods.items()
        if "429" in spec.get("responses", {})
    } == {(endpoint, "post")}

    post = paths[endpoint]["post"]
    assert post["x-permission"] == "transportations.read"
    responses = post["responses"]
    # При пустом теле клиент должен выбросить Error429 без разбора JSON или текста.
    assert "content" not in responses["429"]
    assert not any(header.get("required", False) for header in responses["429"].get("headers", {}).values())
    assert responses["200"]["content"]["application/json"]["schema"]["$ref"] == success_schema
    for status in ("403", "503"):
        assert responses[status]["content"]["application/json"]["schema"]["$ref"] == (
            "../components/schemas/models.yaml#/ApiError"
        )
