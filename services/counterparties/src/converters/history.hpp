#pragma once
#include <array>
#include <audit/actions.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

namespace counterparties::converters {
namespace history {
using Kind = platform::audit::ValueKind;
inline constexpr std::array<std::string_view, 4> kContactParts{
    "name", "position", "email", "phone"};
// Поля карточки контрагента в истории; подписи и значения показывает фронт.
inline constexpr std::array<platform::audit::HistoryField, 12> kFields{{
    {.Name = "name"},
    {.Name = "legal_name"},
    {.Name = "country_code", .Kind = Kind::Code},
    {.Name = "tax_id"},
    {.Name = "kpp"},
    {.Name = "registration_id"},
    {.Name = "legal_address"},
    {.Name = "roles", .Kind = Kind::Set},
    {.Name = "contacts", .Kind = Kind::List, .Parts = kContactParts},
    {.Name = "logist", .Kind = Kind::Code, .Lookup = "employees"},
    {.Name = "archived", .Kind = Kind::Flag},
    {.Name = "own_company", .Kind = Kind::Flag},
}};
}  // namespace history

inline models::CounterpartyEvent Convert(const platform::audit::Entry& row) {
    models::CounterpartyEvent event;
    event.id = row.Id;
    event.actor = row.Actor;
    event.action = row.Action;
    event.occurred_at = row.OccurredAt;
    if (!row.ActorName.empty())
        event.actor_name = row.ActorName;
    event.revision = row.Revision;
    // Создание сравнивается с пустой карточкой, остальное — с достоверным снимком «до».
    const auto before = row.Action == audit::kCreateCounterparty.Name
        ? std::nullopt
        : platform::audit::ReliableBefore(row);
    event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
        platform::audit::Diff(history::kFields, before, row.After));
    return event;
}

inline std::vector<models::CounterpartyEvent> Convert(
    const std::vector<platform::audit::Entry>& rows) {
    std::vector<models::CounterpartyEvent> result;
    result.reserve(rows.size());
    for (const auto& row : rows)
        result.push_back(Convert(row));
    return result;
}
}  // namespace counterparties::converters
