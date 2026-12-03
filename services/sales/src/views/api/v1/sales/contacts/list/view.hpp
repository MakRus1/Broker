#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/contacts/list/requests.hpp>
#include <views/api/v1/sales/contacts/list/responses.hpp>

namespace sales::views::api::v1::sales::contacts::list {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::v1::sales::contacts::list
