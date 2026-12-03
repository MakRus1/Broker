#include <components/inbox.hpp>
#include <platform/auth/identity.hpp>
#include <views/api/v1/notifications/mark_read/view.hpp>

namespace notifications::views::api::v1::notifications::mark_read {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto& identity = caller.User();
    const auto& access_token = caller.AccessToken();

    return Response200{
        .updated = deps.inbox->MarkNotificationsRead(request.body, identity, access_token)};
}
}  // namespace notifications::views::api::v1::notifications::mark_read
