#include <algorithm>
#include <components/inquiries.hpp>
#include <platform/auth/identity.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>
#include <views/api/v1/sales/inquiries/save/view.hpp>

namespace sales::views::api::v1::sales::inquiries::save {
Response View::Handle(Request&& request, const platform::auth::Caller& caller, Deps deps) try {
    const auto& actor = caller.User();
    const auto organization = caller.Organization();
    const auto& token = caller.AccessToken();

    const auto party =
        deps.counterparties
            .ApiV1CounterpartiesGet({.body = {.id = request.body.customer_id}}, token)
            .counterparty;
    if (party.archived)
        throw platform::ApiError<409>{"archived_customer", "Выберите действующего клиента"};
    if (request.body.contact_id.has_value() &&
        std::none_of(party.contacts.begin(), party.contacts.end(),
            [&](const auto& contact) { return contact.id == request.body.contact_id; }))
        throw platform::ApiError<400>{"invalid_contact", "Выберите контактное лицо этого клиента"};

    const auto employees = deps.organizations.ApiOrganizationsEmployeesList(
        {.body = {.limit = 1,
             .organization_id = organization,
             .subject = request.body.manager_subject}},
        token);
    if (employees.items.empty())
        throw platform::ApiError<400>{
            "invalid_manager", "Выберите действующего сотрудника организации"};

    return Response200{.item = deps.inquiries->SaveInquiry(organization, actor, request.body)};
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"reference_forbidden", "Нет доступа к связанным данным"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{
        "reference_not_found", "Связанный объект не найден в организации"};
}

}  // namespace sales::views::api::v1::sales::inquiries::save
