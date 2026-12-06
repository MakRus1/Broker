#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений Logistics: сущности, действия и истории поставки и перевозки.
// Подписи полей и значений показывает фронт.
namespace logistics::audit {
using platform::audit::Entity;
using Field = platform::audit::HistoryField;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::Shipment> kShipment{"shipment"};
inline constexpr auto kCreateShipment = kShipment.Action("create_shipment");
inline constexpr auto kUpdateShipment = kShipment.Action("update_shipment");

inline constexpr Entity<models::ShipmentItem> kShipmentItem{"shipment_item"};
inline constexpr auto kAddItem = kShipmentItem.Action("add_item");
inline constexpr auto kUpdateItem = kShipmentItem.Action("update_item");
inline constexpr auto kCreateTransportations = kShipmentItem.Action("create_transportations");

inline constexpr Entity<models::Transportation> kTransportation{"transportation"};
inline constexpr auto kCreateTransportation = kTransportation.Action("create_transportation");
inline constexpr auto kUpdateTransportation = kTransportation.Action("update_transportation");
inline constexpr auto kSaveRouteSegment = kTransportation.Action("save_route_segment");
inline constexpr auto kRecordActual = kTransportation.Action("record_actual");
inline constexpr auto kCorrectActual = kTransportation.Action("correct_actual");

inline constexpr Entity<models::ShipmentBusinessRules> kShipmentRules{"shipment_rules"};
inline constexpr auto kUpdateShipmentRules = kShipmentRules.Action("update_shipment_rules");

// Поля поставки и плановой позиции в истории.
inline constexpr Field kShipmentFields[]{
    {.Name = "number"},
    {.Name = "status", .Kind = Kind::Code},
    {.Name = "customer_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "recipient_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "logist", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "shipment_date", .Kind = Kind::Date},
    {.Name = "cargo_description"},
    {.Name = "incoterms"},
    {.Name = "carriage_terms"},
    {.Name = "loading"},
    {.Name = "delivery_city"},
    {.Name = "delivery_country", .Kind = Kind::Code},
    {.Name = "delivery_address"},
    {.Name = "reference"},
    {.Name = "customer_booking_number"},
};
inline constexpr Field kItemFields[]{
    {.Name = "container_type_code", .Kind = Kind::Code},
    {.Name = "container_ownership", .Kind = Kind::Code},
    {.Name = "planned_quantity", .Kind = Kind::Number},
};

// Участок маршрута поставки: изменения показываются с предметом route_segment (id участка).
inline constexpr std::string_view kBillParts[]{"number", "date", "leg"};
inline constexpr std::string_view kWaybillParts[]{"number", "date"};
inline constexpr Field kSegmentFields[]{
    {.Name = "type", .Kind = Kind::Code},
    {.Name = "plan.origin_name"},
    {.Name = "plan.origin_country", .Kind = Kind::Code},
    {.Name = "plan.origin_address"},
    {.Name = "plan.destination_name"},
    {.Name = "plan.destination_country", .Kind = Kind::Code},
    {.Name = "plan.destination_address"},
    {.Name = "plan.departure_date", .Kind = Kind::Date},
    {.Name = "plan.arrival_date", .Kind = Kind::Date},
    {.Name = "sea.pol.name"},
    {.Name = "sea.pod.name"},
    {.Name = "sea.departure_terminal_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "sea.arrival_terminal_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "sea.departure_date", .Kind = Kind::Date},
    {.Name = "sea.eta", .Kind = Kind::Date},
    {.Name = "sea.vessel"},
    {.Name = "sea.voyage"},
    {.Name = "sea.booking.number"},
    {.Name = "sea.booking.status", .Kind = Kind::Code},
    {.Name = "sea.booking.placed_date", .Kind = Kind::Date},
    {.Name = "sea.booking.confirmed_date", .Kind = Kind::Date},
    {.Name = "sea.documents", .Kind = Kind::List, .Parts = kBillParts},
    {.Name = "sea.original_received.date", .Kind = Kind::Date},
    {.Name = "sea.telex_release.date", .Kind = Kind::Date},
    {.Name = "air.carrier_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "air.origin_airport.name"},
    {.Name = "air.destination_airport.name"},
    {.Name = "air.flight_number"},
    {.Name = "air.etd", .Kind = Kind::Date},
    {.Name = "air.eta", .Kind = Kind::Date},
    {.Name = "air.departure_date", .Kind = Kind::Date},
    {.Name = "air.arrival_date", .Kind = Kind::Date},
    {.Name = "air.documents", .Kind = Kind::List, .Parts = kWaybillParts},
};
// Участки узнаются по id: перестановка меняет только номер участка (position).
inline constexpr platform::audit::HistoryItems kRoute{
    .Path = "route_segments", .Entity = "route_segment", .Fields = kSegmentFields, .Ordered = true};

// История поставки: поля карточки, участки маршрута по id (перестановка меняет только
// номер участка), изменения плановых позиций по их полям и создание перевозок по позиции.
// Все изменения полей и маршрута поставки журналируются в той же транзакции, так что
// предыдущая запись поставки — достоверное «до».
inline constexpr auto kShipmentHistory =
    kShipment
        .History({kCreateShipment, kUpdateShipment, kAddItem, kUpdateItem, kCreateTransportations},
            kShipmentFields)
        .Items(kRoute)
        .With(kShipmentItem, kItemFields)
        .PreviousIsBefore();

// Поля карточки перевозки; маршрут и фактические даты событие несёт отдельно.
inline constexpr auto kTransportationHistory =
    kTransportation.History({kCreateTransportation, kUpdateTransportation, kSaveRouteSegment,
                                kRecordActual, kCorrectActual},
        {
            {.Name = "type", .Kind = Kind::Code},
            {.Name = "hazardous", .Kind = Kind::Flag},
            {.Name = "container_type_code", .Kind = Kind::Code},
            {.Name = "container_iso_code", .Kind = Kind::Code},
            {.Name = "container_ownership", .Kind = Kind::Code},
            {.Name = "container_number"},
        });
}  // namespace logistics::audit
