#pragma once
#include <converters/items.hpp>
#include <converters/sales_common.hpp>
#include <vector>

namespace web_bff::converters::sales {
inline clients::sales::models::RfqQuoteLine Convert(const models::sales::RfqQuoteLine& value) {
    clients::sales::models::RfqQuoteLine result;
    result.id = value.id;
    result.label_id = value.label_id;
    result.label_name = value.label_name;
    result.price = Convert(value.price);
    result.quantity_milli = value.quantity_milli;
    result.unit = Convert(value.unit);
    return result;
}

inline clients::sales::models::RfqQuote Convert(const models::sales::RfqQuote& value) {
    clients::sales::models::RfqQuote result;
    result.delivery_days = value.delivery_days;
    result.id = value.id;
    result.lines = ConvertItems(value.lines, [](const auto& item) { return Convert(item); });
    result.note = value.note;
    result.supplier_id = value.supplier_id;
    result.supplier_name = value.supplier_name;
    result.title = value.title;
    result.valid_until = value.valid_until;
    return result;
}

inline clients::sales::models::RfqStatus Convert(const models::sales::RfqStatus& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::RfqStatus{});
}

template <typename Result = clients::sales::models::SaveRfqRequest>
Result Convert(const models::sales::SaveRfqRequest& value) {
    Result result;
    result.answer_by = value.answer_by;
    result.expected_revision = value.expected_revision;
    result.id = value.id;
    result.inquiry_id = value.inquiry_id;
    result.note = value.note;
    result.quotes = ConvertItems(value.quotes, [](const auto& item) { return Convert(item); });
    result.responsible_subject = value.responsible_subject;
    result.route_segment_id = value.route_segment_id;
    result.status = Convert(value.status);
    result.title = value.title;
    return result;
}

inline models::sales::RfqQuoteLine Convert(const clients::sales::models::RfqQuoteLine& value) {
    models::sales::RfqQuoteLine result;
    result.id = value.id;
    result.label_id = value.label_id;
    result.label_name = value.label_name;
    result.price = Convert(value.price);
    result.quantity_milli = value.quantity_milli;
    result.unit = Convert(value.unit);
    return result;
}

inline models::sales::RfqQuote Convert(const clients::sales::models::RfqQuote& value) {
    models::sales::RfqQuote result;
    result.delivery_days = value.delivery_days;
    result.id = value.id;
    result.lines = ConvertItems(value.lines, [](const auto& item) { return Convert(item); });
    result.note = value.note;
    result.supplier_id = value.supplier_id;
    result.supplier_name = value.supplier_name;
    result.title = value.title;
    result.valid_until = value.valid_until;
    return result;
}

inline models::sales::RfqStatus Convert(const clients::sales::models::RfqStatus& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::RfqStatus{});
}

inline models::sales::RfqInput Convert(const clients::sales::models::RfqInput& value) {
    models::sales::RfqInput result;
    result.answer_by = value.answer_by;
    result.id = value.id;
    result.inquiry_id = value.inquiry_id;
    result.note = value.note;
    result.quotes = ConvertItems(value.quotes, [](const auto& item) { return Convert(item); });
    result.responsible_subject = value.responsible_subject;
    result.route_segment_id = value.route_segment_id;
    result.status = Convert(value.status);
    result.title = value.title;
    return result;
}

inline models::sales::Rfq Convert(const clients::sales::models::Rfq& value) {
    models::sales::Rfq result;
    result.input = Convert(value.input);
    result.inquiry_number = value.inquiry_number;
    result.revision = value.revision;
    result.route_segment = Convert(value.route_segment);
    return result;
}

inline clients::sales::models::ProposalSuggestionStrategy Convert(
    const models::sales::ProposalSuggestionStrategy& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::ProposalSuggestionStrategy{});
}

inline models::sales::ProposalSuggestionGap Convert(
    const clients::sales::models::ProposalSuggestionGap& value) {
    return {.name = value.name,
        .reason = models::sales::ParseEnumScalar(clients::sales::models::EnumValue(value.reason),
            models::sales::ProposalSuggestionGapReason{}),
        .segment = value.segment};
}

inline models::sales::ProposalSuggestionPrice Convert(
    const clients::sales::models::ProposalSuggestionPrice& value) {
    return {.currency = value.currency,
        .net_minor = value.net_minor,
        .reporting_net_minor = value.reporting_net_minor,
        .source = Convert(value.source)};
}

template <typename T> auto ConvertRfqItems(const std::vector<T>& values) {
    return ConvertItems(values, [](const auto& item) { return Convert(item); });
}
}  // namespace web_bff::converters::sales
