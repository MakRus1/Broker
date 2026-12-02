#pragma once
#include <array>
#include <platform/audit/changes.hpp>

// Поля карточек, запросов, контактов, предложений и запросов ставок в истории; подписи и
// значения показывает фронт.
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

// Итоги предложения в валюте отчёта; строки — по услугам, ключ строки — input.id.
inline constexpr std::array<Field, 8> kProposalFields{{
    {.Name = "input.title"},
    {.Name = "status", .Kind = Kind::Code},
    {.Name = "input.calculation_date", .Kind = Kind::Date},
    {.Name = "input.valid_until", .Kind = Kind::Date},
    {.Name = "input.delivery_days", .Kind = Kind::Number},
    {.Name = "input.note"},
    {.Name = "reporting.sale.net_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "reporting.currency"},
    {.Name = "reporting.purchase.net_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "reporting.currency"},
}};
inline constexpr std::array<Field, 6> kProposalLineFields{{
    {.Name = "label_name"},
    {.Name = "supplier_name"},
    {.Name = "input.quantity_milli", .Kind = Kind::Number, .Scale = 3},
    {.Name = "input.sale.price_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "input.sale.currency"},
    {.Name = "input.purchase.price_minor",
        .Kind = Kind::Money,
        .Scale = 2,
        .Currency = "input.purchase.currency"},
    {.Name = "input.note"},
}};
inline constexpr std::array<platform::audit::HistoryItems, 1> kProposalItems{{
    {.Path = "lines",
        .Key = "input.id",
        .Entity = "proposal_line",
        .Fields = kProposalLineFields,
        .Ordered = true},
}};

inline constexpr std::array<Field, 5> kRfqFields{{
    {.Name = "input.title"},
    {.Name = "input.status", .Kind = Kind::Code},
    {.Name = "input.responsible_subject", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "input.answer_by", .Kind = Kind::Date},
    {.Name = "input.note"},
}};
inline constexpr std::array<Field, 5> kRfqQuoteFields{{
    {.Name = "title"},
    {.Name = "supplier_name"},
    {.Name = "valid_until", .Kind = Kind::Date},
    {.Name = "delivery_days", .Kind = Kind::Number},
    {.Name = "note"},
}};
inline constexpr std::array<platform::audit::HistoryItems, 1> kRfqItems{{
    {.Path = "input.quotes", .Entity = "rfq_quote", .Fields = kRfqQuoteFields},
}};
}  // namespace sales::converters::history
