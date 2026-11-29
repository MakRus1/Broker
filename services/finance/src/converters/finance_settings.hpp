#pragma once
#include <models/finance_settings_row.hpp>
#include <openapi/models.hpp>
#include <userver/storages/postgres/result_set.hpp>

namespace finance::converters {
inline models::FinanceSettings ToFinanceSettings(const models::FinanceSettingsRow& row) {
    return {.incoming_number_template = row.IncomingNumberTemplate,
        .outgoing_number_template = row.OutgoingNumberTemplate,
        .reporting_currency = row.Currency,
        .reset_numbers_yearly = row.ResetNumbersYearly,
        .revision = row.Revision};
}

// Строка настроек или настройки по умолчанию, если организация их ещё не сохраняла.
inline models::FinanceSettings ToFinanceSettings(
    const userver::storages::postgres::ResultSet& rows) {
    if (rows.IsEmpty())
        return {.incoming_number_template = "ВС-{sequence}/{yyyy}",
            .outgoing_number_template = "ИС-{sequence}/{yyyy}",
            .reporting_currency = "RUB",
            .reset_numbers_yearly = false,
            .revision = 0};
    return ToFinanceSettings(
        rows.AsSingleRow<models::FinanceSettingsRow>(userver::storages::postgres::kRowTag));
}
}  // namespace finance::converters
