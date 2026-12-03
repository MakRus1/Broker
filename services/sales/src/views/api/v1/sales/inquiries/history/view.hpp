#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/history/requests.hpp>
#include <views/api/v1/sales/inquiries/history/responses.hpp>

namespace sales::views::api::v1::sales::inquiries::history {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::v1::sales::inquiries::history
