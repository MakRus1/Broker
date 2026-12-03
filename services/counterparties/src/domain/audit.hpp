#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений контрагентов: действия, которые пишутся в change_log, и история.
// Подписи полей и значений показывает фронт.
namespace counterparties::audit {
using platform::audit::Entity;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::Counterparty> kCounterparty{"counterparty"};
inline constexpr auto kCreateCounterparty = kCounterparty.Action("create_counterparty");
inline constexpr auto kUpdateCounterparty = kCounterparty.Action("update_counterparty");
inline constexpr auto kArchiveCounterparty = kCounterparty.Action("archive_counterparty");
inline constexpr auto kRestoreCounterparty = kCounterparty.Action("restore_counterparty");

inline constexpr Entity<models::BankAccount> kBankAccount{"bank_account"};
inline constexpr auto kSaveBankAccount = kBankAccount.Action("save_bank_account");

inline constexpr std::string_view kContactParts[]{"name", "position", "email", "phone"};

inline constexpr auto kCounterpartyHistory = kCounterparty.History(
    {kCreateCounterparty, kUpdateCounterparty, kArchiveCounterparty, kRestoreCounterparty},
    {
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
    });
}  // namespace counterparties::audit
