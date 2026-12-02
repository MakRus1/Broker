#pragma once
#include <openapi/models.hpp>

namespace counterparties::domain {
models::Counterparty NormalizeAndValidateCounterparty(models::Counterparty value);
}  // namespace counterparties::domain
