#pragma once
#include <openapi/models.hpp>
#include <platform/handler_error.hpp>
#include <platform/registry.hpp>
#include <platform/registry_page.hpp>
#include <sales/sql_queries.hpp>
#include <userver/formats/json.hpp>
#include <userver/storages/postgres/io/date.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace sales::registry_query {
namespace registry = platform::registry;
using Date = userver::utils::datetime::Date;
using Kind = registry::FieldKind;
inline constexpr registry::Field<boost::uuids::uuid> kOrganization{
    "organization_id", "organization_id"};
inline constexpr registry::Field<boost::uuids::uuid> kCustomer{"customer_id", "customer_id"};
inline constexpr registry::Field<boost::uuids::uuid> kShipment{"shipment_id", "shipment_id"};

inline constexpr registry::RegistryField kIdField{
    .Name = "id", .Kind = Kind::Ref, .Column = "id", .Visible = false, .Identity = true};
inline constexpr registry::RegistryField kCustomerField{.Name = "customer_id",
    .Kind = Kind::Ref,
    .Column = "customer_id",
    .Lookup = "counterparties",
    .Sortable = false};
// Сотрудник хранится текстовым subject, а не UUID: это код с подписью из справочника.
inline constexpr registry::RegistryField kManagerField{.Name = "manager_subject",
    .Kind = Kind::Code,
    .Column = "manager_subject",
    .Lookup = "employees",
    .Sortable = false};

// Каталоги реестров: каждое поле описано один раз, выражения строит библиотека.
inline constexpr std::array<registry::RegistryField, 8> kCardFields{{
    kIdField,
    kCustomerField,
    kManagerField,
    {.Name = "stage_id", .Kind = Kind::Ref, .Column = "stage_id", .Label = R"((SELECT stage->>'name'
            FROM sales_settings, jsonb_array_elements(stages) AS stage
            WHERE sales_settings.organization_id = sales_cards.organization_id
                AND stage->>'id' = sales_cards.stage_id::TEXT))"},
    {.Name = "source", .Kind = Kind::Code, .Column = "source"},
    {.Name = "next_action",
        .Kind = Kind::Text,
        .Column = "COALESCE(btrim(next_action), '')",
        .Label = "next_action"},
    {.Name = "next_action_date", .Kind = Kind::Date, .Column = "next_action_date"},
    {.Name = "has_contacts",
        .Kind = Kind::Flag,
        .Column = R"(EXISTS (
    SELECT 1 FROM sales_contacts AS contact
    WHERE contact.organization_id = sales_cards.organization_id
        AND contact.card_id = sales_cards.id
))",
        .Sortable = false},
}};
inline constexpr std::array<registry::RegistryField, 9> kInquiryFields{{
    kIdField,
    kCustomerField,
    kManagerField,
    {.Name = "number", .Kind = Kind::Text, .Column = "number", .Natural = true},
    {.Name = "status", .Kind = Kind::Code, .Column = "status"},
    {.Name = "cargo_description",
        .Kind = Kind::Text,
        .Column = "COALESCE(cargo_description, '')",
        .Label = "cargo_description"},
    {.Name = "ready_date", .Kind = Kind::Date, .Column = "ready_date"},
    {.Name = "desired_delivery_date", .Kind = Kind::Date, .Column = "desired_delivery_date"},
    {.Name = "shipment_id",
        .Kind = Kind::Ref,
        .Column = "shipment_id",
        .Lookup = "shipments",
        .Sortable = false},
}};

inline registry::QueryBuilder CardsFilters(const models::ListSalesRequest& body,
    const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    registry::QueryBuilder query{
        sql::kListCards, registry::RegistryOrderBy(kCardFields, body.sort), body.descending};
    query.WhereEqual(kOrganization, organization);
    if (body.customer_id.has_value())
        query.WhereEqual(kCustomer, body.customer_id.value());
    registry::ApplyFilters(query, kCardFields, body.filters, exclude);
    return query;
}

inline const registry::Definition kCardsRegistry{
    kCardFields, sql::kCardsFilterValues, &CardsFilters};

inline registry::QueryBuilder InquiriesFilters(const models::ListSalesRequest& body,
    const boost::uuids::uuid& organization,
    const std::optional<std::string>& exclude = std::nullopt) {
    registry::QueryBuilder query{
        sql::kListInquiries, registry::RegistryOrderBy(kInquiryFields, body.sort), body.descending};
    query.WhereEqual(kOrganization, organization);
    if (body.customer_id.has_value())
        query.WhereEqual(kCustomer, body.customer_id.value());
    if (body.shipment_id.has_value())
        query.WhereEqual(kShipment, body.shipment_id.value());
    registry::ApplyFilters(query, kInquiryFields, body.filters, exclude);
    return query;
}

inline const registry::Definition kInquiriesRegistry{
    kInquiryFields, sql::kInquiriesFilterValues, &InquiriesFilters};

}  // namespace sales::registry_query
