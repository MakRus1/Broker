#pragma once
#include <clients/sales/client.hpp>
#include <converters/history.hpp>
#include <converters/items.hpp>
#include <converters/registry.hpp>
#include <converters/sales_common.hpp>
#include <openapi/models.hpp>
#include <vector>

namespace web_bff::converters::sales {
inline clients::sales::models::ContactKind Convert(const models::sales::ContactKind& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::ContactKind{});
}

template <typename Result = clients::sales::models::AddSalesContactRequest>
Result Convert(const models::sales::AddSalesContactRequest& value) {
    Result result;
    result.card_id = value.card_id;
    result.contact_date = value.contact_date;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.kind = Convert(value.kind);
    result.next_action = value.next_action;
    result.next_action_date = value.next_action_date;
    result.result = value.result;
    return result;
}

inline clients::sales::models::ProposalLine Convert(const models::sales::ProposalLine& value) {
    clients::sales::models::ProposalLine result;
    result.id = value.id;
    result.label_id = value.label_id;
    result.note = value.note;
    if (value.purchase.has_value()) {
        result.purchase.emplace();
        result.purchase.value() = Convert(value.purchase.value());
    }
    result.quantity_milli = value.quantity_milli;
    if (value.quote_source.has_value()) {
        result.quote_source.emplace();
        result.quote_source.value() = Convert(value.quote_source.value());
    }
    result.route_segment_id = value.route_segment_id;
    result.sale = Convert(value.sale);
    result.supplier_id = value.supplier_id;
    result.unit = Convert(value.unit);
    return result;
}

template <typename Result = clients::sales::models::CreateShipmentRequest>
Result Convert(const models::sales::CreateShipmentRequest& value) {
    Result result;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    return result;
}

inline clients::sales::models::InquiryStatus Convert(const models::sales::InquiryStatus& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::InquiryStatus{});
}

template <typename Result = clients::sales::models::ListSalesContactsRequest>
Result Convert(const models::sales::ListSalesContactsRequest& value) {
    Result result;
    result.before = value.before;
    result.card_id = value.card_id;
    result.limit = value.limit;
    return result;
}

template <typename Result = clients::sales::models::ListSalesRequest>
Result Convert(const models::sales::ListSalesRequest& value) {
    Result result;
    result.cursor = ConvertRegistryCursor<clients::sales::models::RegistryCursor>(value.cursor);
    result.customer_id = value.customer_id;
    result.descending = value.descending;
    result.filters = ConvertRegistryFilters<clients::sales::models::RegistryFilter>(value.filters);
    result.limit = value.limit;
    result.shipment_id = value.shipment_id;
    result.sort = value.sort;
    return result;
}

inline clients::sales::models::ProposalActionRequest_action Convert(
    const models::sales::ProposalActionRequest_action& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::ProposalActionRequest_action{});
}

template <typename Result = clients::sales::models::ProposalActionRequest>
Result Convert(const models::sales::ProposalActionRequest& value) {
    Result result;
    result.action = Convert(value.action);
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    return result;
}

template <typename Result = clients::sales::models::SalesFilterValuesRequest>
Result Convert(const models::sales::SalesFilterValuesRequest& value) {
    Result result;
    result.after = value.after;
    result.candidates = value.candidates;
    result.field = value.field;
    result.limit = value.limit;
    result.query = value.query;
    result.registry = Convert(value.registry);
    return result;
}

template <typename Result = clients::sales::models::SaveInquiryRequest>
Result Convert(const models::sales::SaveInquiryRequest& value) {
    Result result;
    result.contact_id = value.contact_id;
    result.cargo_description = value.cargo_description;
    result.carriage_terms = value.carriage_terms;
    result.customer_id = value.customer_id;
    result.delivery_address = value.delivery_address;
    result.delivery_city = value.delivery_city;
    result.delivery_country = value.delivery_country;
    result.desired_delivery_date = value.desired_delivery_date;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.incoterms = value.incoterms;
    result.loading = value.loading;
    result.manager_subject = value.manager_subject;
    result.note = value.note;
    result.ready_date = value.ready_date;
    if (value.planned_containers.has_value()) {
        result.planned_containers.emplace();
        for (const auto& item : value.planned_containers.value()) {
            result.planned_containers.value().push_back({
                .container_ownership = clients::sales::models::ParseEnumScalar(
                    models::sales::EnumValue(item.container_ownership),
                    clients::sales::models::ContainerOwnership{}),
                .container_type_code = item.container_type_code,
                .planned_quantity = item.planned_quantity,
            });
        }
    }
    result.route_segments.reserve(value.route_segments.size());
    for (const auto& item : value.route_segments)
        result.route_segments.push_back(Convert(item));
    result.status = Convert(value.status);
    return result;
}

template <typename Result = clients::sales::models::SaveProposalRequest>
Result Convert(const models::sales::SaveProposalRequest& value) {
    Result result;
    result.calculation_date = value.calculation_date;
    result.delivery_days = value.delivery_days;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.inquiry_id = value.inquiry_id;
    result.lines.reserve(value.lines.size());
    for (const auto& item : value.lines)
        result.lines.push_back(Convert(item));
    result.note = value.note;
    result.title = value.title;
    result.valid_until = value.valid_until;
    return result;
}

template <typename Result = clients::sales::models::SaveSalesCardRequest>
Result Convert(const models::sales::SaveSalesCardRequest& value) {
    Result result;
    result.customer_id = value.customer_id;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.manager_subject = value.manager_subject;
    result.next_action = value.next_action;
    result.next_action_date = value.next_action_date;
    result.note = value.note;
    result.source = value.source;
    result.stage_id = value.stage_id;
    return result;
}

template <typename Result = clients::sales::models::UpdateSalesContactRequest>
Result Convert(const models::sales::UpdateSalesContactRequest& value) {
    Result result;
    result.card_id = value.card_id;
    result.contact_date = value.contact_date;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.kind = Convert(value.kind);
    result.next_action = value.next_action;
    result.next_action_date = value.next_action_date;
    result.result = value.result;
    return result;
}

inline models::sales::ContactKind Convert(const clients::sales::models::ContactKind& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::ContactKind{});
}

inline models::sales::ProposalLine Convert(const clients::sales::models::ProposalLine& value) {
    models::sales::ProposalLine result;
    result.id = value.id;
    result.label_id = value.label_id;
    result.note = value.note;
    if (value.purchase.has_value()) {
        result.purchase.emplace();
        result.purchase.value() = Convert(value.purchase.value());
    }
    result.quantity_milli = value.quantity_milli;
    if (value.quote_source.has_value()) {
        result.quote_source.emplace();
        result.quote_source.value() = Convert(value.quote_source.value());
    }
    result.route_segment_id = value.route_segment_id;
    result.sale = Convert(value.sale);
    result.supplier_id = value.supplier_id;
    result.unit = Convert(value.unit);
    return result;
}

inline models::sales::ProposalAmounts Convert(
    const clients::sales::models::ProposalAmounts& value) {
    models::sales::ProposalAmounts result;
    result.net_minor = value.net_minor;
    result.total_minor = value.total_minor;
    result.vat_minor = value.vat_minor;
    return result;
}

inline models::sales::CalculatedProposalLine Convert(
    const clients::sales::models::CalculatedProposalLine& value) {
    models::sales::CalculatedProposalLine result;
    result.input = Convert(value.input);
    result.label_name = value.label_name;
    if (value.purchase.has_value()) {
        result.purchase.emplace();
        result.purchase.value() = Convert(value.purchase.value());
    }
    result.sale = Convert(value.sale);
    result.supplier_name = value.supplier_name;
    return result;
}

inline models::sales::InquiryStatus Convert(const clients::sales::models::InquiryStatus& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::InquiryStatus{});
}

// Строка реестра запросов получает те же поля, что и сам запрос.
template <typename Out = models::sales::Inquiry>
Out Convert(const clients::sales::models::Inquiry& value) {
    Out result;
    result.contact_id = value.contact_id;
    result.accepted_proposal_id = value.accepted_proposal_id;
    result.accepted_proposal_revision = value.accepted_proposal_revision;
    result.cargo_description = value.cargo_description;
    result.carriage_terms = value.carriage_terms;
    result.conversion_error = value.conversion_error;
    result.converting = value.converting;
    result.customer_id = value.customer_id;
    result.delivery_address = value.delivery_address;
    result.delivery_city = value.delivery_city;
    result.delivery_country = value.delivery_country;
    result.desired_delivery_date = value.desired_delivery_date;
    result.id = value.id;
    result.incoterms = value.incoterms;
    result.loading = value.loading;
    result.manager_subject = value.manager_subject;
    result.note = value.note;
    result.number = value.number;
    result.organization_id = value.organization_id;
    result.ready_date = value.ready_date;
    result.revision = value.revision;
    if (value.planned_containers.has_value()) {
        result.planned_containers.emplace();
        for (const auto& item : value.planned_containers.value()) {
            result.planned_containers.value().push_back({
                .container_ownership = models::sales::ParseEnumScalar(
                    clients::sales::models::EnumValue(item.container_ownership),
                    models::sales::ContainerOwnership{}),
                .container_type_code = item.container_type_code,
                .planned_quantity = item.planned_quantity,
            });
        }
    }
    result.route_segments.reserve(value.route_segments.size());
    for (const auto& item : value.route_segments)
        result.route_segments.push_back(Convert(item));
    result.shipment_id = value.shipment_id;
    result.status = Convert(value.status);
    return result;
}

inline models::RegistryCursor Convert(const clients::sales::models::RegistryCursor& value) {
    models::RegistryCursor result;
    result.date_value = value.date_value;
    result.id = value.id;
    result.scope = value.scope;
    result.text_value = value.text_value;
    return result;
}

inline models::sales::ProposalInput Convert(const clients::sales::models::ProposalInput& value) {
    models::sales::ProposalInput result;
    result.calculation_date = value.calculation_date;
    result.delivery_days = value.delivery_days;
    result.id = value.id;
    result.inquiry_id = value.inquiry_id;
    result.lines.reserve(value.lines.size());
    for (const auto& item : value.lines)
        result.lines.push_back(Convert(item));
    result.note = value.note;
    result.title = value.title;
    result.valid_until = value.valid_until;
    return result;
}

inline models::sales::ProposalTotal Convert(const clients::sales::models::ProposalTotal& value) {
    models::sales::ProposalTotal result;
    result.currency = value.currency;
    result.purchase = Convert(value.purchase);
    result.sale = Convert(value.sale);
    return result;
}

inline models::sales::ProposalStatus Convert(const clients::sales::models::ProposalStatus& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::ProposalStatus{});
}

inline models::sales::Proposal Convert(const clients::sales::models::Proposal& value) {
    models::sales::Proposal result;
    result.customer_name = value.customer_name;
    result.input = Convert(value.input);
    result.inquiry_revision = value.inquiry_revision;
    result.lines.reserve(value.lines.size());
    for (const auto& item : value.lines)
        result.lines.push_back(Convert(item));
    result.rates.reserve(value.rates.size());
    for (const auto& item : value.rates)
        result.rates.push_back(Convert(item));
    result.reporting = Convert(value.reporting);
    result.reporting_currency = value.reporting_currency;
    result.revision = value.revision;
    result.status = Convert(value.status);
    result.totals.reserve(value.totals.size());
    for (const auto& item : value.totals)
        result.totals.push_back(Convert(item));
    return result;
}

// Строка воронки получает те же поля, что и сама карточка.
template <typename Out = models::sales::SalesCard>
Out Convert(const clients::sales::models::SalesCard& value) {
    Out result;
    result.customer_id = value.customer_id;
    result.id = value.id;
    result.manager_subject = value.manager_subject;
    result.next_action = value.next_action;
    result.next_action_date = value.next_action_date;
    result.note = value.note;
    result.organization_id = value.organization_id;
    result.revision = value.revision;
    result.source = value.source;
    result.stage_id = value.stage_id;
    return result;
}

inline models::sales::SalesContact Convert(const clients::sales::models::SalesContact& value) {
    models::sales::SalesContact result;
    result.author_issuer = value.author_issuer;
    result.author_subject = value.author_subject;
    result.card_id = value.card_id;
    result.contact_date = value.contact_date;
    result.created_at = value.created_at;
    result.id = value.id;
    result.kind = Convert(value.kind);
    result.next_action = value.next_action;
    result.next_action_date = value.next_action_date;
    result.result = value.result;
    result.revision = value.revision;
    return result;
}

inline models::sales::SalesStage Convert(const clients::sales::models::SalesStage& value) {
    models::sales::SalesStage result;
    result.enabled = value.enabled;
    result.id = value.id;
    result.name = value.name;
    return result;
}

template <typename T> auto Convert(const std::vector<T>& values) {
    return ConvertItems(values, [](const auto& item) { return Convert(item); });
}
}  // namespace web_bff::converters::sales
