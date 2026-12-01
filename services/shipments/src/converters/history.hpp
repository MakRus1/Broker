#pragma once
#include <array>
#include <iterator>
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>
#include <vector>

namespace shipments::converters {
namespace history {
using Kind = platform::audit::ValueKind;
using Field = platform::audit::HistoryField;
// Поля поставки и плановой позиции в истории; подписи и значения показывает фронт.
inline constexpr std::array<Field, 14> kShipmentFields{{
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
}};
inline constexpr std::array<Field, 3> kItemFields{{
    {.Name = "container_type_code", .Kind = Kind::Code},
    {.Name = "container_ownership", .Kind = Kind::Code},
    {.Name = "planned_quantity", .Kind = Kind::Number},
}};

// Участок маршрута поставки: изменения показываются с предметом route_segment (id участка).
inline constexpr std::array<std::string_view, 3> kBillParts{"number", "date", "leg"};
inline constexpr std::array<std::string_view, 2> kWaybillParts{"number", "date"};
inline constexpr std::array<Field, 33> kSegmentFields{{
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
}};
// Участки узнаются по id: перестановка меняет только номер участка (position).
inline constexpr platform::audit::HistoryItems kRoute{
    .Path = "route_segments", .Entity = "route_segment", .Fields = kSegmentFields, .Ordered = true};
}  // namespace history

inline models::ShipmentEvent ConvertHistory(const platform::audit::Entry& row) {
    models::ShipmentEvent event;
    event.id = row.Id;
    event.entity = ParseEnumScalar(row.Entity, models::ShipmentHistoryEntity{});
    event.entity_id = row.EntityId;
    event.action = row.Action;
    event.actor = row.Actor;
    if (!row.ActorName.empty())
        event.actor_name = row.ActorName;
    event.occurred_at = row.OccurredAt.GetUnderlying();
    event.revision = row.Revision.value_or(0);
    if (event.entity == models::ShipmentHistoryEntity::ShipmentItem) {
        event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
            platform::audit::Changes(history::kItemFields, row));
        return event;
    }
    // До V0046 добавление позиции повышало редакцию поставки без записи её снимка, поэтому
    // у старых поставок в журнале есть пропуски редакций. Все изменения полей и маршрута
    // поставки журналируются в той же транзакции, так что предыдущая запись поставки —
    // достоверное состояние «до».
    auto changes = platform::audit::Diff(history::kShipmentFields, row.Before, row.After);
    auto route = platform::audit::ItemChanges(history::kRoute, row.Before, row.After);
    changes.insert(changes.end(), std::make_move_iterator(route.begin()),
        std::make_move_iterator(route.end()));
    event.changes = platform::audit::ConvertChanges<models::HistoryChange>(changes);
    return event;
}

inline std::vector<models::ShipmentEvent> ConvertHistory(
    const std::vector<platform::audit::Entry>& rows) {
    std::vector<models::ShipmentEvent> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(ConvertHistory(row));
    return result;
}
}  // namespace shipments::converters
