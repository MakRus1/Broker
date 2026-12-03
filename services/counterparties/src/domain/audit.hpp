#pragma once
#include <array>
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений контрагентов: действия, которые пишутся в change_log, и поля истории.
// Подписи полей и значений показывает фронт.
namespace counterparties::audit {
using platform::audit::Action;
using Kind = platform::audit::ValueKind;

inline constexpr Action<models::Counterparty> kCreateCounterparty{
    "counterparty", "create_counterparty"};
inline constexpr Action<models::Counterparty> kUpdateCounterparty{
    "counterparty", "update_counterparty"};
inline constexpr Action<models::Counterparty> kArchiveCounterparty{
    "counterparty", "archive_counterparty"};
inline constexpr Action<models::Counterparty> kRestoreCounterparty{
    "counterparty", "restore_counterparty"};
inline constexpr Action<models::BankAccount> kSaveBankAccount{"bank_account", "save_bank_account"};

inline constexpr platform::audit::History<models::Counterparty, 4> kCounterpartyHistory{
    "counterparty",
    {kCreateCounterparty.Name, kUpdateCounterparty.Name, kArchiveCounterparty.Name,
        kRestoreCounterparty.Name}};

inline constexpr std::array<std::string_view, 4> kContactParts{
    "name", "position", "email", "phone"};
inline constexpr std::array<platform::audit::HistoryField, 12> kCounterpartyFields{{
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
}  // namespace counterparties::audit
