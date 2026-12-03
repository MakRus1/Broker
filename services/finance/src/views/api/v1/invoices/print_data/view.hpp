#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/invoices/print_data/requests.hpp>
#include <views/api/v1/invoices/print_data/responses.hpp>

namespace finance::views::api::v1::invoices::print_data {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::invoices::print_data
