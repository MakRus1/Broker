#pragma once
#include <openapi/models.hpp>
#include <platform/audit/audit.hpp>
#include <platform/audit/changes.hpp>

// Журнал изменений перевозок. Подписи полей и значений показывает фронт.
namespace transportations::audit {
using platform::audit::Entity;
using Kind = platform::audit::ValueKind;

inline constexpr Entity<models::Transportation> kTransportation{"transportation"};
inline constexpr auto kCreateTransportation = kTransportation.Action("create_transportation");
inline constexpr auto kUpdateTransportation = kTransportation.Action("update_transportation");
inline constexpr auto kSetRoute = kTransportation.Action("set_route");
inline constexpr auto kRecordActual = kTransportation.Action("record_actual");
inline constexpr auto kCorrectActual = kTransportation.Action("correct_actual");

inline constexpr Entity<models::CreationOperation> kCreationOperation{"creation_operation"};
inline constexpr auto kEnsureCreated = kCreationOperation.Action("ensure_created");

// Поля карточки перевозки; маршрут и фактические даты событие несёт отдельно.
inline constexpr auto kTransportationHistory = kTransportation.History(
    {kCreateTransportation, kUpdateTransportation, kSetRoute, kRecordActual, kCorrectActual},
    {
        {.Name = "type", .Kind = Kind::Code},
        {.Name = "hazardous", .Kind = Kind::Flag},
        {.Name = "container_type_code", .Kind = Kind::Code},
        {.Name = "container_iso_code", .Kind = Kind::Code},
        {.Name = "container_ownership", .Kind = Kind::Code},
        {.Name = "container_number"},
    });
}  // namespace transportations::audit
