#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/shipments/dictionaries/requests.hpp>
#include <views/api/v1/shipments/dictionaries/responses.hpp>

namespace shipments::views::api::v1::shipments::dictionaries {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace shipments::views::api::v1::shipments::dictionaries
