#pragma once
#include <boost/uuid/uuid.hpp>
#include <clients/counterparties/client.hpp>
#include <string_view>
#include <vector>

// Стороны договора и их счета в Counterparties. Нет доступа — 403 forbidden_party, стороны нет
// в организации — 404 party_not_found.
namespace contracts::clients::counterparties {

models::Counterparty FindParty(
    const Client& client, std::string_view token, const boost::uuids::uuid& id);
std::vector<models::BankAccount> ListPartyAccounts(
    const Client& client, std::string_view token, const boost::uuids::uuid& id);

}  // namespace contracts::clients::counterparties
