#include <components/counterparties.hpp>
#include <views/api/v1/counterparties/get_batch/view.hpp>

namespace counterparties::views::api::v1::counterparties::get_batch {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) {
    return Response200{
        .items = deps.counterparties->GetBatch(caller.Organization(), request.body.ids)};
}
}  // namespace counterparties::views::api::v1::counterparties::get_batch
