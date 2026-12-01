#include <components/financial_history.hpp>
#include <permissions/permissions.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/payments/history/view.hpp>

namespace finance::views::api::v1::payments::history {
Response View::Handle(
    Request&& request, userver::server::request::RequestContext& context, Deps deps) {
    const auto& identity = platform::auth::GetIdentity(context);
    const auto organization = platform::auth::GetOrganization(identity);
    platform::auth::CheckPermission(context, permissions::FINANCE_READ_PAYMENTS);

    // В истории платежа нет записей других документов: распределение по счетам
    // хранится в самом платеже, а номера счетов Web получает отдельно по своим правам.
    const auto value = deps.history->GetHistory(organization, request.body,
        models::FinancialHistorySource::Payment, /*include_related=*/false);
    return Response200{.items = value.items};
}
}  // namespace finance::views::api::v1::payments::history
