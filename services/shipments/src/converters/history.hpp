#pragma once
#include <array>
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
    // Добавление позиции повышает редакцию поставки без записи её снимка, поэтому редакции
    // поставки в журнале идут с пропусками. Все изменения полей поставки журналируются в той же
    // транзакции, так что предыдущая запись поставки — достоверное состояние «до».
    event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
        platform::audit::Diff(history::kShipmentFields, row.Before, row.After));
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
