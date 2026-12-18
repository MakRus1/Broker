#pragma once
#include <clients/sales/client.hpp>
#include <openapi/models.hpp>

namespace web_bff::converters::sales {
inline clients::sales::models::TransportLocationKind Convert(
    const models::sales::TransportLocationKind& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::TransportLocationKind{});
}

inline clients::sales::models::TransportLocation Convert(
    const models::sales::TransportLocation& value) {
    clients::sales::models::TransportLocation result;
    result.code = value.code;
    result.country_code = value.country_code;
    result.id = value.id;
    result.kind = Convert(value.kind);
    result.name = value.name;
    return result;
}

inline clients::sales::models::AirDetails Convert(const models::sales::AirDetails& value) {
    clients::sales::models::AirDetails result;
    result.arrival_date = value.arrival_date;
    result.carrier_id = value.carrier_id;
    result.departure_date = value.departure_date;
    if (value.destination_airport.has_value()) {
        result.destination_airport.emplace();
        result.destination_airport.value() = Convert(value.destination_airport.value());
    }
    result.eta = value.eta;
    result.etd = value.etd;
    result.flight_number = value.flight_number;
    if (value.origin_airport.has_value()) {
        result.origin_airport.emplace();
        result.origin_airport.value() = Convert(value.origin_airport.value());
    }
    return result;
}

inline clients::sales::models::PriceMode Convert(const models::sales::PriceMode& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::PriceMode{});
}

inline clients::sales::models::VatMode Convert(const models::sales::VatMode& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::VatMode{});
}

inline clients::sales::models::ProposalPrice Convert(const models::sales::ProposalPrice& value) {
    clients::sales::models::ProposalPrice result;
    result.currency = value.currency;
    result.price_minor = value.price_minor;
    result.price_mode = Convert(value.price_mode);
    result.vat_mode = Convert(value.vat_mode);
    result.vat_rate_basis_points = value.vat_rate_basis_points;
    return result;
}

inline clients::sales::models::ProposalQuoteSource Convert(
    const models::sales::ProposalQuoteSource& value) {
    clients::sales::models::ProposalQuoteSource result;
    result.line_id = value.line_id;
    result.quote_id = value.quote_id;
    result.revision = value.revision;
    result.rfq_id = value.rfq_id;
    return result;
}

inline clients::sales::models::FinancialLabelUnit Convert(
    const models::sales::FinancialLabelUnit& value) {
    return clients::sales::models::ParseEnumScalar(
        models::sales::EnumValue(value), clients::sales::models::FinancialLabelUnit{});
}

template <typename Result = clients::sales::models::IdRequest>
Result Convert(const models::sales::IdRequest& value) {
    Result result;
    result.id = value.id;
    return result;
}

inline clients::sales::models::SeaDetails Convert(const models::sales::SeaDetails& value) {
    clients::sales::models::SeaDetails result;
    result.arrival_terminal_id = value.arrival_terminal_id;
    result.departure_date = value.departure_date;
    result.departure_terminal_id = value.departure_terminal_id;
    result.eta = value.eta;
    if (value.pod.has_value()) {
        result.pod.emplace();
        result.pod.value() = Convert(value.pod.value());
    }
    if (value.pol.has_value()) {
        result.pol.emplace();
        result.pol.value() = Convert(value.pol.value());
    }
    result.vessel = value.vessel;
    result.voyage = value.voyage;
    return result;
}

inline clients::sales::models::RoutePlan Convert(const models::sales::RoutePlan& value) {
    return {.arrival_date = value.arrival_date,
        .departure_date = value.departure_date,
        .destination_address = value.destination_address,
        .destination_country = value.destination_country,
        .destination_name = value.destination_name,
        .origin_address = value.origin_address,
        .origin_country = value.origin_country,
        .origin_name = value.origin_name};
}

inline clients::sales::models::ShipmentRouteSegment Convert(
    const models::sales::ShipmentRouteSegment& value) {
    clients::sales::models::ShipmentRouteSegment result;
    if (value.plan.has_value())
        result.plan = Convert(value.plan.value());
    if (value.air.has_value()) {
        result.air.emplace();
        result.air.value() = Convert(value.air.value());
    }
    result.id = value.id;
    if (value.sea.has_value()) {
        result.sea.emplace();
        result.sea.value() = Convert(value.sea.value());
    }
    result.type = value.type;
    return result;
}

inline models::sales::TransportLocationKind Convert(
    const clients::sales::models::TransportLocationKind& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::TransportLocationKind{});
}

inline models::sales::TransportLocation Convert(
    const clients::sales::models::TransportLocation& value) {
    models::sales::TransportLocation result;
    result.code = value.code;
    result.country_code = value.country_code;
    result.id = value.id;
    result.kind = Convert(value.kind);
    result.name = value.name;
    return result;
}

inline models::sales::AirDetails Convert(const clients::sales::models::AirDetails& value) {
    models::sales::AirDetails result;
    result.arrival_date = value.arrival_date;
    result.carrier_id = value.carrier_id;
    result.departure_date = value.departure_date;
    if (value.destination_airport.has_value()) {
        result.destination_airport.emplace();
        result.destination_airport.value() = Convert(value.destination_airport.value());
    }
    result.eta = value.eta;
    result.etd = value.etd;
    result.flight_number = value.flight_number;
    if (value.origin_airport.has_value()) {
        result.origin_airport.emplace();
        result.origin_airport.value() = Convert(value.origin_airport.value());
    }
    return result;
}

inline models::sales::PriceMode Convert(const clients::sales::models::PriceMode& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::PriceMode{});
}

inline models::sales::VatMode Convert(const clients::sales::models::VatMode& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::VatMode{});
}

inline models::sales::ProposalPrice Convert(const clients::sales::models::ProposalPrice& value) {
    models::sales::ProposalPrice result;
    result.currency = value.currency;
    result.price_minor = value.price_minor;
    result.price_mode = Convert(value.price_mode);
    result.vat_mode = Convert(value.vat_mode);
    result.vat_rate_basis_points = value.vat_rate_basis_points;
    return result;
}

inline models::sales::ProposalQuoteSource Convert(
    const clients::sales::models::ProposalQuoteSource& value) {
    models::sales::ProposalQuoteSource result;
    result.line_id = value.line_id;
    result.quote_id = value.quote_id;
    result.revision = value.revision;
    result.rfq_id = value.rfq_id;
    result.valid_until = value.valid_until;
    return result;
}

inline models::sales::FinancialLabelUnit Convert(
    const clients::sales::models::FinancialLabelUnit& value) {
    return models::sales::ParseEnumScalar(
        clients::sales::models::EnumValue(value), models::sales::FinancialLabelUnit{});
}

inline models::sales::SeaDetails Convert(const clients::sales::models::SeaDetails& value) {
    models::sales::SeaDetails result;
    result.arrival_terminal_id = value.arrival_terminal_id;
    result.departure_date = value.departure_date;
    result.departure_terminal_id = value.departure_terminal_id;
    result.eta = value.eta;
    if (value.pod.has_value()) {
        result.pod.emplace();
        result.pod.value() = Convert(value.pod.value());
    }
    if (value.pol.has_value()) {
        result.pol.emplace();
        result.pol.value() = Convert(value.pol.value());
    }
    result.vessel = value.vessel;
    result.voyage = value.voyage;
    return result;
}

inline models::sales::RoutePlan Convert(const clients::sales::models::RoutePlan& value) {
    return {.arrival_date = value.arrival_date,
        .departure_date = value.departure_date,
        .destination_address = value.destination_address,
        .destination_country = value.destination_country,
        .destination_name = value.destination_name,
        .origin_address = value.origin_address,
        .origin_country = value.origin_country,
        .origin_name = value.origin_name};
}

inline models::sales::ShipmentRouteSegment Convert(
    const clients::sales::models::ShipmentRouteSegment& value) {
    models::sales::ShipmentRouteSegment result;
    if (value.plan.has_value())
        result.plan = Convert(value.plan.value());
    if (value.air.has_value()) {
        result.air.emplace();
        result.air.value() = Convert(value.air.value());
    }
    result.id = value.id;
    if (value.sea.has_value()) {
        result.sea.emplace();
        result.sea.value() = Convert(value.sea.value());
    }
    result.type = value.type;
    return result;
}

inline models::sales::ProposalRate Convert(const clients::sales::models::ProposalRate& value) {
    models::sales::ProposalRate result;
    result.currency = value.currency;
    result.rate_millionths = value.rate_millionths;
    return result;
}
}  // namespace web_bff::converters::sales
