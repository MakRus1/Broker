#pragma once
#include <openapi/models.hpp>

namespace counterparties::domain {
void NormalizeAndValidateBankAccount(models::BankAccount& value);
}  // namespace counterparties::domain
