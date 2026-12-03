#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений договоров. Подписи полей и значений показывает фронт.
namespace contracts::audit {
using platform::audit::Entity;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::Contract> kContract{"contract"};
inline constexpr auto kCreateContract = kContract.Action("create_contract");
inline constexpr auto kUpdateContract = kContract.Action("update_contract");

inline constexpr auto kContractHistory = kContract.History({kCreateContract, kUpdateContract},
    {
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
    });
}  // namespace contracts::audit
