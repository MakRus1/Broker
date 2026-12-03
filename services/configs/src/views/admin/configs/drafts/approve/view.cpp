#include <components/config_store.hpp>
#include <converters/draft.hpp>
#include <platform/auth/identity.hpp>
#include <views/admin/configs/drafts/approve/view.hpp>

namespace configs::views::admin::configs::drafts::approve {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    const auto draft = deps.store->ApproveDraft(request.body, caller.User());
    return ::configs::converters::ToApiDraft<Response200>(draft);
}
}  // namespace configs::views::admin::configs::drafts::approve
