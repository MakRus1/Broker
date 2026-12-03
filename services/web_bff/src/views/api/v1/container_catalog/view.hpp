#pragma once
#include <deps.hpp>
#include <platform/browser/session.hpp>
#include <views/api/v1/container_catalog/requests.hpp>
#include <views/api/v1/container_catalog/responses.hpp>

namespace web_bff::views::api::v1::container_catalog {
struct View {
    static Response Handle(Request&&, const platform::browser::BrowserSession&, Deps);
};
}  // namespace web_bff::views::api::v1::container_catalog
