#pragma once
#include <array>
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>
#include <vector>

namespace contracts::converters {
namespace history {
using Kind = platform::audit::ValueKind;
// Поля договора в истории; подписи и значения показывает фронт.
inline constexpr std::array<platform::audit::HistoryField, 11> kFields{{
    {.Name = "number"},
    {.Name = "contract_date", .Kind = Kind::Date},
    {.Name = "valid_until", .Kind = Kind::Date},
    {.Name = "own_company_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "own_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "counterparty_id", .Kind = Kind::Ref, .Lookup = "counterparties"},
    {.Name = "counterparty_bank_account_id", .Kind = Kind::Ref, .Lookup = "bank_accounts"},
    {.Name = "currency", .Kind = Kind::Code},
    {.Name = "payment_delay_days", .Kind = Kind::Number},
    {.Name = "note"},
    {.Name = "archived", .Kind = Kind::Flag},
}};
}  // namespace history

inline std::vector<models::ContractEvent> ConvertHistory(
    const std::vector<platform::audit::Entry>& rows) {
    std::vector<models::ContractEvent> result;
    result.reserve(rows.size());
    for (const auto& row : rows) {
        models::ContractEvent event;
        event.id = row.Id;
        event.action = row.Action;
        event.actor = row.Actor;
        if (!row.ActorName.empty())
            event.actor_name = row.ActorName;
        event.occurred_at = row.OccurredAt.GetUnderlying();
        event.revision = row.Revision.value_or(0);
        event.changes = platform::audit::ConvertChanges<models::HistoryChange>(
            platform::audit::Changes(history::kFields, row));
        result.push_back(std::move(event));
    }
    return result;
}
}  // namespace contracts::converters
