#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/filter_values/requests.hpp>
#include <views/api/v1/sales/inquiries/filter_values/responses.hpp>

namespace sales::views::api::v1::sales::inquiries::filter_values {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::v1::sales::inquiries::filter_values
