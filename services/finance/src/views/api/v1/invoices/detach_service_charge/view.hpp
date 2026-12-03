#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/invoices/detach_service_charge/requests.hpp>
#include <views/api/v1/invoices/detach_service_charge/responses.hpp>

namespace finance::views::api::v1::invoices::detach_service_charge {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::invoices::detach_service_charge
