#include <clients/counterparties.hpp>
#include <platform/handler_error.hpp>
#include <platform/http_client.hpp>

namespace contracts::clients::counterparties {

models::Counterparty FindParty(
    const Client& client, std::string_view token, const boost::uuids::uuid& id) try {
    return client.ApiV1CounterpartiesGet({.body = {.id = id}}, token).counterparty;
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"forbidden_party", "Нет доступа к сторонам или счетам договора"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{"party_not_found", "Сторона договора не найдена в организации"};
}

std::vector<models::BankAccount> ListPartyAccounts(
    const Client& client, std::string_view token, const boost::uuids::uuid& id) try {
    return client.ApiV1CounterpartiesBankAccountsList({.body = {.counterparty_id = id}}, token)
        .items;
} catch (const platform::http::ErrorByStatus<403>&) {

    throw platform::ApiError<403>{"forbidden_party", "Нет доступа к сторонам или счетам договора"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw platform::ApiError<404>{"party_not_found", "Сторона договора не найдена в организации"};
}

}  // namespace contracts::clients::counterparties
