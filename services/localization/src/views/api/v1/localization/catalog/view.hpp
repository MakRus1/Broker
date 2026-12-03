#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/localization/catalog/requests.hpp>
#include <views/api/v1/localization/catalog/responses.hpp>

namespace localization::views::api::v1::localization::catalog {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace localization::views::api::v1::localization::catalog
