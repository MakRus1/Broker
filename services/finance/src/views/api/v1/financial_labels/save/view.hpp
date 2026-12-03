#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/financial_labels/save/requests.hpp>
#include <views/api/v1/financial_labels/save/responses.hpp>

namespace finance::views::api::v1::financial_labels::save {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace finance::views::api::v1::financial_labels::save
