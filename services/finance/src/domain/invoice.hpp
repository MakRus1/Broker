#pragma once
#include <boost/uuid/uuid.hpp>
#include <cstdint>
#include <models/pg/invoice_raw.hpp>
#include <models/pg/service_charge_raw.hpp>
#include <openapi/models.hpp>
#include <set>
#include <vector>

namespace finance::domain {
inline constexpr std::size_t kMaxInvoiceServiceCharges = 500;

// Счёт вместе с составом и суммой оплат. Все правила изменения счёта собраны здесь:
// компоненты загружают счёт через storage, меняют его этими методами и сохраняют обратно.
struct Invoice {
    models::pg::InvoiceRaw Row;
    // Снимки услуг в составе счёта, по возрастанию id — в том же порядке, что в базе.
    std::vector<models::pg::ServiceChargeRaw> Charges;
    // Сумма распределённых на счёт оплат из неархивных платежей.
    std::int64_t PaidMinor = 0;
    // Редакция счёта в базе. Сохранение проверяет, что она не изменилась.
    std::int64_t StoredRevision = 0;

    // Новый состав счёта из формы: каждая услуга подходит счёту, суммы пересчитаны.
    void SetCharges(std::vector<models::pg::ServiceChargeRaw> charges);
    // Включить услугу. expected_revision — редакция, которую видел пользователь.
    void Include(const models::pg::ServiceChargeRaw& charge, std::int64_t expected_revision);
    // Обновить снимок уже включённой услуги после её изменения.
    void Replace(const models::pg::ServiceChargeRaw& charge);
    // Исключить услугу из счёта.
    void Remove(const boost::uuids::uuid& service_charge_id);
    // Оплаченный счёт менять нельзя: сначала снимается распределение оплаты.
    void RequireUnpaid() const;
    // Услуги, которые входят в действующий счёт; у архивного счёта таких нет.
    std::set<boost::uuids::uuid> IncludedCharges() const;
};

// Услуги, которые вошли в счёт или вышли из него: изменение счёта попадает в их историю.
std::vector<boost::uuids::uuid> ChangedCharges(
    const std::set<boost::uuids::uuid>& before, const std::set<boost::uuids::uuid>& after);

// Исходящий счёт собирается из доходов, входящий — из расходов.
models::ServiceChargeDirection ServiceChargeDirectionFor(models::InvoiceDirection direction);

// Услуга подходит счёту: те же стороны, договор, валюта и направление, услуга не в архиве.
void RequireMatches(
    const models::pg::InvoiceRaw& invoice, const models::pg::ServiceChargeRaw& charge);
}  // namespace finance::domain
