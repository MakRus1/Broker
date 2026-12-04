#pragma once
#include <clients/contracts.hpp>
#include <clients/counterparties.hpp>
#include <clients/shipments.hpp>
#include <clients/transportations.hpp>
#include <openapi/models.hpp>

#include <initializer_list>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <vector>

// Подписи ссылок в строках реестров и карточках: BFF сам берёт названия и номера
// у соседних сервисов, чтобы фронт получал данные, готовые к показу. Один запрос на справочник: в
// ответе не больше 100 разных ID одного справочника, а справочник отдаёт до 100 записей за запрос.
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

inline Labels ContractNumbers(const clients::contracts::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    Labels result;
    for (const auto& item : clients::contracts::ListByIds(client, ids, access_token))
        result.emplace(item.id, item.number);
    return result;
}

// Подписи для ответа карточки: список «ID → подпись» по всем справочникам сразу.
inline std::vector<models::finance::ReferenceLabel> LabelList(
    std::initializer_list<const Labels*> labels) {
    std::vector<models::finance::ReferenceLabel> result;
    for (const auto* values : labels)
        for (const auto& [id, label] : *values)
            result.push_back({.id = id, .label = label});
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
