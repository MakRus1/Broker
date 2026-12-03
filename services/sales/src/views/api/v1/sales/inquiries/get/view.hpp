#pragma once
#include <deps.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/sales/inquiries/get/requests.hpp>
#include <views/api/v1/sales/inquiries/get/responses.hpp>

namespace sales::views::api::v1::sales::inquiries::get {
class View {
  public:
    static Response Handle(Request&& request, const platform::auth::Caller& caller, Deps deps);
};
}  // namespace sales::views::api::v1::sales::inquiries::get
