#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/counterparties/get_batch/requests.hpp>
#include <views/api/v1/counterparties/get_batch/responses.hpp>

namespace counterparties::views::api::v1::counterparties::get_batch {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace counterparties::views::api::v1::counterparties::get_batch
