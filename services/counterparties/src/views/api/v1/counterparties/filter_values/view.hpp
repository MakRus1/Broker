#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/counterparties/filter_values/requests.hpp>
#include <views/api/v1/counterparties/filter_values/responses.hpp>

namespace counterparties::views::api::v1::counterparties::filter_values {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace counterparties::views::api::v1::counterparties::filter_values
