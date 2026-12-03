#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/service_charges/save/requests.hpp>
#include <views/api/v1/service_charges/save/responses.hpp>

namespace web_bff::views::api::v1::service_charges::save {
class View {
  public:
    static Response Handle(
        Request&& request, const platform::browser::BrowserSession& session, Deps deps);
};
}  // namespace web_bff::views::api::v1::service_charges::save
