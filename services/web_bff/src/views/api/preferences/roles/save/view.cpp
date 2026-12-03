#include <components/preferences.hpp>
#include <platform/browser/session.hpp>
#include <utility>
#include <views/api/preferences/roles/save/view.hpp>

namespace web_bff::views::api::preferences::roles::save {
Response View::Handle(
    Request&& request, const platform::browser::BrowserSession& session, Deps deps) {
    auto result = deps.preferences.SaveRoleRegistryDefault(request.body, session.Access);
    return Response200{.item = std::move(result)};
}
}  // namespace web_bff::views::api::preferences::roles::save
