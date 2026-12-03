#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/counterparties/get/requests.hpp>
#include <views/api/v1/counterparties/get/responses.hpp>

namespace counterparties::views::api::v1::counterparties::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace counterparties::views::api::v1::counterparties::get
