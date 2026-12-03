#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/counterparties/lookup/requests.hpp>
#include <views/api/v1/counterparties/lookup/responses.hpp>

namespace counterparties::views::api::v1::counterparties::lookup {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace counterparties::views::api::v1::counterparties::lookup
