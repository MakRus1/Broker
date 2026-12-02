#include <clients/counterparties.hpp>
#include <models/errors.hpp>
#include <platform/http_client.hpp>

namespace contracts::clients::counterparties {
namespace {
// Осмысленные ответы Counterparties как ошибки договора; сбой соседа обрабатывает handler.
template <typename Call> auto Request(Call&& call) try {
    return call();
} catch (const platform::http::ErrorByStatus<403>&) {

    throw ApiError<403>{"forbidden_party", "Нет доступа к сторонам или счетам договора"};
} catch (const platform::http::ErrorByStatus<404>&) {
    throw ApiError<404>{"party_not_found", "Сторона договора не найдена в организации"};
}
}  // namespace

models::Counterparty FindParty(
    const Client& client, std::string_view token, const boost::uuids::uuid& id) {
    return Request(
        [&] { return client.ApiV1CounterpartiesGet({.body = {.id = id}}, token).counterparty; });
}

std::vector<models::BankAccount> ListPartyAccounts(
    const Client& client, std::string_view token, const boost::uuids::uuid& id) {
    return Request([&] {
        return client.ApiV1CounterpartiesBankAccountsList({.body = {.counterparty_id = id}}, token)
            .items;
    });
}

}  // namespace contracts::clients::counterparties
