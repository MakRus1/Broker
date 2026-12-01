#pragma once
#include <array>
#include <platform/audit/changes.hpp>

// Поля карточек, запросов и контактов продаж в истории; подписи и значения показывает фронт.
namespace sales::converters::history {
using Kind = platform::audit::ValueKind;
using Field = platform::audit::HistoryField;

inline constexpr std::array<Field, 7> kCardFields{{
    {.Name = "customer_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "manager_subject", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "stage_id", .Kind = Kind::Ref, .Lookup = "sales_stages"},
    {.Name = "source"},
    {.Name = "next_action"},
    {.Name = "next_action_date", .Kind = Kind::Date},
    {.Name = "note"},
}};

inline constexpr std::array<Field, 16> kInquiryFields{{
    {.Name = "number"},
    {.Name = "status", .Kind = Kind::Code},
    {.Name = "customer_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "manager_subject", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "contact_id", .Kind = Kind::Ref, .Lookup = "customer_contacts"},
    {.Name = "cargo_description"},
    {.Name = "ready_date", .Kind = Kind::Date},
    {.Name = "desired_delivery_date", .Kind = Kind::Date},
    {.Name = "incoterms"},
    {.Name = "carriage_terms"},
    {.Name = "loading"},
    {.Name = "delivery_city"},
    {.Name = "delivery_country", .Kind = Kind::Code},
    {.Name = "delivery_address"},
    {.Name = "shipment_id", .Kind = Kind::Ref, .Lookup = "shipments"},
    {.Name = "note"},
}};

inline constexpr std::array<Field, 5> kContactFields{{
    {.Name = "kind", .Kind = Kind::Code},
    {.Name = "contact_date", .Kind = Kind::Date},
    {.Name = "result"},
    {.Name = "next_action"},
    {.Name = "next_action_date", .Kind = Kind::Date},
}};
}  // namespace sales::converters::history
