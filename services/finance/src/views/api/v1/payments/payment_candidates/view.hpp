#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/payments/payment_candidates/requests.hpp>
#include <views/api/v1/payments/payment_candidates/responses.hpp>

namespace finance::views::api::v1::payments::payment_candidates {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::payments::payment_candidates
