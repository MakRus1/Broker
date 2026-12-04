#pragma once
#include <clients/counterparties.hpp>
#include <clients/shipments.hpp>
#include <clients/transportations.hpp>

#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>

// Подписи ссылок в строках реестров: BFF сам берёт названия и номера у соседних сервисов,
// чтобы фронт получал строки, готовые к показу. Один запрос на справочник: на странице
// не больше 100 строк, а справочник отдаёт до 100 записей за запрос.
// Если подписи нет (нет права, запись не найдена, сервис не ответил), фронт пишет «недоступно».
// Причина сбоя остаётся в логе BFF.
namespace web_bff::converters {
using Labels = std::map<boost::uuids::uuid, std::string>;

inline Labels CounterpartyNames(const clients::counterparties::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    Labels result;
    for (const auto& item : clients::counterparties::ListByIds(client, ids, access_token))
        result.emplace(item.id, item.name);
    return result;
}

inline Labels ShipmentNumbers(const clients::shipments::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    Labels result;
    for (const auto& item : clients::shipments::ListByIds(client, ids, access_token))
        result.emplace(item.id, item.number);
    return result;
}

inline Labels ContainerNumbers(const clients::transportations::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    Labels result;
    for (const auto& item : clients::transportations::ListByIds(client, ids, access_token))
        if (item.container_number.has_value() && !item.container_number->empty())
            result.emplace(item.id, *item.container_number);
    return result;
}

inline std::optional<std::string> Label(
    const Labels& labels, const std::optional<boost::uuids::uuid>& id) {
    if (!id.has_value())
        return std::nullopt;
    const auto found = labels.find(*id);
    if (found == labels.end())
        return std::nullopt;
    return found->second;
}
}  // namespace web_bff::converters
