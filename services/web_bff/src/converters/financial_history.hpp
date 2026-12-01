#pragma once
#include <clients/finance/client.hpp>
#include <converters/history.hpp>
#include <openapi/models.hpp>

namespace web_bff::converters {
inline models::finance::FinancialHistoryEvent Convert(
    const clients::finance::models::FinancialHistoryEvent& value) {
    models::finance::FinancialHistoryEvent result;
    result.id = value.id;
    result.entity =
        models::finance::ParseEnumScalar(clients::finance::models::EnumValue(value.entity),
            models::finance::FinancialHistorySource{});
    result.entity_id = value.entity_id;
    result.action = value.action;
    result.actor = value.actor;
    result.actor_name = value.actor_name;
    result.occurred_at = value.occurred_at;
    result.revision = value.revision;
    result.changes = ConvertHistoryChanges<models::finance::HistoryChange>(value.changes);
    return result;
}
}  // namespace web_bff::converters
