#include <components/inquiries.hpp>
#include <components/rfq.hpp>
#include <components/rfq_rules.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <views/api/v1/sales/proposals/suggest/view.hpp>

namespace sales::views::api::v1::sales::proposals::suggest {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto organization = caller.Organization();
    const auto inquiry = deps.inquiries->FindInquiry(organization, request.body.inquiry_id);

    switch (request.body.strategy) {
    case models::ProposalSuggestionStrategy::MinimumPurchase: {
        auto result = deps.rfq->SuggestMinimumPurchase(
            inquiry, request.body.calculation_date, caller.AccessToken());
        return Response200{.gaps = std::move(result.gaps),
            .items = std::move(result.items),
            .prices = std::move(result.prices),
            .rates = std::move(result.rates),
            .reporting_currency = std::move(result.reporting_currency),
            .selected = std::move(result.selected)};
    }
    }
    throw platform::ApiError<400>{"unsupported_strategy", "Стратегия подбора не поддерживается"};
}
}  // namespace sales::views::api::v1::sales::proposals::suggest
