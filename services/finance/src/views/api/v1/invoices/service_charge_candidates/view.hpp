#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/invoices/service_charge_candidates/requests.hpp>
#include <views/api/v1/invoices/service_charge_candidates/responses.hpp>

namespace finance::views::api::v1::invoices::service_charge_candidates {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::invoices::service_charge_candidates
