#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/internal/localization/sources/upsert/requests.hpp>
#include <views/api/internal/localization/sources/upsert/responses.hpp>

namespace localization::views::api::internal::localization::sources::upsert {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace localization::views::api::internal::localization::sources::upsert
