#include <components/financial_history.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/payments/history/view.hpp>

namespace finance::views::api::v1::payments::history {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();

    // В истории платежа нет записей других документов: распределение по счетам
    // хранится в самом платеже, а номера счетов Web получает отдельно по своим правам.
    const auto value = deps.history->GetHistory(organization, request.body,
        models::FinancialHistorySource::Payment, /*include_related=*/false);
    return Response200{.items = value.items};
}
}  // namespace finance::views::api::v1::payments::history
