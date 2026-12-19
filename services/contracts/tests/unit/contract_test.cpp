#include <domain/contract.hpp>
#include <platform/handler_error.hpp>
#include <userver/utest/utest.hpp>
#include <userver/utils/boost_uuid4.hpp>
#include <userver/utils/datetime/date.hpp>

namespace contracts::domain {
namespace {
models::SaveContractRequest MakeContract() {
    models::SaveContractRequest request{};
    request.own_company_id =
        userver::utils::BoostUuidFromString("00000000-0000-0000-0000-000000000001");
    request.counterparty_id =
        userver::utils::BoostUuidFromString("00000000-0000-0000-0000-000000000002");
    request.contract_date = userver::utils::datetime::Date{2026, 1, 1};
    request.currency = "RUB";
    request.expected_revision = 0;
    return request;
}

void ExpectEmptyNumber(models::SaveContractRequest& request) {
    try {
        NormalizeAndValidateContract(request);
        FAIL() << "Ожидалась ошибка empty_number";
    } catch (const platform::ApiError<400>& error) {
        EXPECT_EQ(error.Code, "empty_number");
    }
}

UTEST(ContractNumbering, MissingNumberOnCreateRequestsAutomaticNumber) {
    auto request = MakeContract();
    NormalizeAndValidateContract(request);
    EXPECT_FALSE(request.number.has_value());
}

UTEST(ContractNumbering, BlankNumberOnCreateIsRejected) {
    auto request = MakeContract();
    request.number = "   ";
    ExpectEmptyNumber(request);
}

UTEST(ContractNumbering, MissingNumberOnUpdateIsRejected) {
    auto request = MakeContract();
    request.expected_revision = 1;
    ExpectEmptyNumber(request);
}
}  // namespace
}  // namespace contracts::domain
