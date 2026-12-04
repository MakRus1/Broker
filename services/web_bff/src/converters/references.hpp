#pragma once
#include <clients/counterparties.hpp>
#include <clients/shipments.hpp>
#include <clients/transportations.hpp>
#include <openapi/models.hpp>

#include <cstddef>
#include <initializer_list>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

// Подписи ссылок в строках реестров: BFF сам берёт названия и номера у соседних сервисов,
// чтобы фронт получал строки, готовые к показу.
namespace web_bff::converters {
// ID → подпись. std::nullopt — справочник не ответил. Нет записи — нет права или записи.
using Labels = std::optional<std::map<boost::uuids::uuid, std::string>>;

template <typename Items, typename Get>
std::set<boost::uuids::uuid> Ids(const Items& items, Get get) {
    std::set<boost::uuids::uuid> result;
    for (const auto& item : items) {
        const std::optional<boost::uuids::uuid> id = get(item);
        if (id.has_value())
            result.insert(*id);
    }
    return result;
}

// Справочники отдают не больше 100 записей за запрос, поэтому ID читаются пачками.
template <typename List, typename Item>
Labels ReadLabels(const std::set<boost::uuids::uuid>& ids, List list, Item label) {
    constexpr std::size_t kBatch = 100;
    std::map<boost::uuids::uuid, std::string> result;
    std::set<boost::uuids::uuid> batch;
    const auto flush = [&]() {
        const auto items = list(batch);
        batch.clear();
        if (!items.has_value())
            return false;
        for (const auto& item : *items)
            if (auto value = label(item); value.has_value())
                result.emplace(item.id, std::move(*value));
        return true;
    };
    for (const auto& id : ids) {
        batch.insert(id);
        if (batch.size() == kBatch && !flush())
            return std::nullopt;
    }
    if (!batch.empty() && !flush())
        return std::nullopt;
    return result;
}

inline Labels CounterpartyNames(const clients::counterparties::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    return ReadLabels(
        ids,
        [&](const auto& batch) {
            return clients::counterparties::ListByIds(client, batch, access_token);
        },
        [](const auto& item) { return std::optional{item.name}; });
}

inline Labels ShipmentNumbers(const clients::shipments::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    return ReadLabels(
        ids,
        [&](const auto& batch) {
            return clients::shipments::ListByIds(client, batch, access_token);
        },
        [](const auto& item) { return std::optional{item.number}; });
}

inline Labels ContainerNumbers(const clients::transportations::Client& client,
    const std::set<boost::uuids::uuid>& ids, std::string_view access_token) {
    return ReadLabels(
        ids,
        [&](const auto& batch) {
            return clients::transportations::ListByIds(client, batch, access_token);
        },
        [](const auto& item) {
            return item.container_number.has_value() && !item.container_number->empty()
                ? item.container_number
                : std::nullopt;
        });
}

inline std::optional<std::string> Label(
    const Labels& labels, const std::optional<boost::uuids::uuid>& id) {
    if (!labels.has_value() || !id.has_value())
        return std::nullopt;
    const auto found = labels->find(*id);
    return found == labels->end() ? std::nullopt : std::optional{found->second};
}

// Справочники, которые не ответили: реестр открывается без их подписей и сообщает об этом.
inline std::optional<std::vector<models::RegistryReference>> Unavailable(
    std::initializer_list<std::pair<models::RegistryReference, const Labels*>> labels) {
    std::vector<models::RegistryReference> result;
    for (const auto& [reference, values] : labels)
        if (!values->has_value())
            result.push_back(reference);
    if (result.empty())
        return std::nullopt;
    return result;
}
}  // namespace web_bff::converters
