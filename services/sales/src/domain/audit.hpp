#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений продаж: карточки, контакты, запросы, предложения и запросы ставок.
// Подписи полей и значений показывает фронт.
namespace sales::audit {
using platform::audit::Entity;
using Field = platform::audit::HistoryField;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::SalesCard> kCard{"card"};
inline constexpr auto kCreateCard = kCard.Action("create_card");
inline constexpr auto kUpdateCard = kCard.Action("update_card");
inline constexpr auto kSetNextAction = kCard.Action("set_next_action");

inline constexpr Entity<models::SalesContact> kContact{"contact"};
inline constexpr auto kAddContact = kContact.Action("add_contact");
inline constexpr auto kUpdateContact = kContact.Action("update_contact");

inline constexpr Entity<models::Inquiry> kInquiry{"inquiry"};
inline constexpr auto kCreateInquiry = kInquiry.Action("create_inquiry");
inline constexpr auto kUpdateInquiry = kInquiry.Action("update_inquiry");
inline constexpr auto kSetAcceptedProposal = kInquiry.Action("set_accepted_proposal");
inline constexpr auto kCompleteConversion = kInquiry.Action("complete_conversion");
inline constexpr auto kRejectConversion = kInquiry.Action("reject_conversion");

inline constexpr Entity<models::Proposal> kProposal{"proposal"};
inline constexpr auto kCreateProposal = kProposal.Action("create_proposal");
inline constexpr auto kUpdateProposal = kProposal.Action("update_proposal");
inline constexpr auto kOfferProposal = kProposal.Action("offer_proposal");
inline constexpr auto kAcceptProposal = kProposal.Action("accept_proposal");

inline constexpr Entity<models::Rfq> kRfq{"rfq"};
inline constexpr auto kCreateRfq = kRfq.Action("create_rfq");
inline constexpr auto kUpdateRfq = kRfq.Action("update_rfq");

inline constexpr Field kCardFields[]{
    {.Name = "customer_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "manager_subject", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "stage_id", .Kind = Kind::Ref, .Lookup = "sales_stages"},
    {.Name = "source"},
    {.Name = "next_action"},
    {.Name = "next_action_date", .Kind = Kind::Date},
    {.Name = "note"},
};

inline constexpr Field kInquiryFields[]{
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
};

inline constexpr Field kContactFields[]{
    {.Name = "kind", .Kind = Kind::Code},
    {.Name = "contact_date", .Kind = Kind::Date},
    {.Name = "result"},
    {.Name = "next_action"},
    {.Name = "next_action_date", .Kind = Kind::Date},
};

// Итоги предложения в валюте отчёта; строки — по услугам, ключ строки — input.id.
inline constexpr Field kProposalFields[]{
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
};
inline constexpr Field kProposalLineFields[]{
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
};
inline constexpr platform::audit::HistoryItems kProposalLines{.Path = "lines",
    .Key = "input.id",
    .Entity = "proposal_line",
    .Fields = kProposalLineFields,
    .Ordered = true};

inline constexpr Field kRfqFields[]{
    {.Name = "input.title"},
    {.Name = "input.status", .Kind = Kind::Code},
    {.Name = "input.responsible_subject", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "input.answer_by", .Kind = Kind::Date},
    {.Name = "input.note"},
};
inline constexpr Field kRfqQuoteFields[]{
    {.Name = "title"},
    {.Name = "supplier_name"},
    {.Name = "valid_until", .Kind = Kind::Date},
    {.Name = "delivery_days", .Kind = Kind::Number},
    {.Name = "note"},
};
inline constexpr platform::audit::HistoryItems kRfqQuotes{
    .Path = "input.quotes", .Entity = "rfq_quote", .Fields = kRfqQuoteFields};

inline constexpr auto kCardHistory =
    kCard.History({kCreateCard, kUpdateCard, kSetNextAction}, kCardFields);
inline constexpr auto kContactHistory =
    kContact.History({kAddContact, kUpdateContact}, kContactFields);
inline constexpr auto kInquiryHistory = kInquiry.History(
    {kCreateInquiry, kUpdateInquiry, kSetAcceptedProposal, kCompleteConversion, kRejectConversion},
    kInquiryFields);
// Строки предложения узнаются по input.id; порядок строк значим.
inline constexpr auto kProposalHistory =
    kProposal
        .History(
            {kCreateProposal, kUpdateProposal, kOfferProposal, kAcceptProposal}, kProposalFields)
        .Items(kProposalLines);
inline constexpr auto kRfqHistory =
    kRfq.History({kCreateRfq, kUpdateRfq}, kRfqFields).Items(kRfqQuotes);
}  // namespace sales::audit
