#pragma once
#include <openapi/models.hpp>

// Правила договора без SQL.
namespace contracts::domain {

// Проверяет номер, даты и стороны договора, обрезает пробелы в номере и примечании.
void NormalizeAndValidateContract(models::SaveContractRequest& value);

}  // namespace contracts::domain
