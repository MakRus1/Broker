#include <domain/inquiry.hpp>
#include <platform/route_plan.hpp>
#include <set>
#include <userver/utils/text_light.hpp>

namespace sales::domain {

void RequireEditable(const models::Inquiry& inquiry) {
    if (inquiry.converting || inquiry.shipment_id)
        throw platform::ApiError<409>{"conversion_started", "Запрос уже передан в поставку"};
}

void ValidateSave(
    const models::SaveInquiryRequest& request, const std::optional<models::Inquiry>& previous) {
    platform::ValidateRoutePlans(request.route_segments);
    if (request.planned_containers.has_value()) {
        std::set<std::pair<std::string, models::ContainerOwnership>> positions;
        for (const auto& item : request.planned_containers.value()) {
            if (!positions.emplace(item.container_type_code, item.container_ownership).second)
                throw platform::ApiError<400>{"duplicate_container_position",
                    "Укажите одну позицию для каждого типа контейнера и принадлежности"};
        }
    }
    if (!previous.has_value()) {
        if (request.status != models::InquiryStatus::Draft)
            throw platform::ApiError<400>{"invalid_status", "Новый запрос должен быть черновиком"};
    } else {
        RequireEditable(*previous);
        if (previous->status == models::InquiryStatus::Agreed && request.status == previous->status)
            throw platform::ApiError<409>{
                "agreed_request", "Верните запрос в работу перед изменением"};
    }
    if (request.ready_date.has_value() && request.desired_delivery_date.has_value() &&
        request.desired_delivery_date < request.ready_date)
        throw platform::ApiError<400>{
            "invalid_dates", "Дата доставки не может быть раньше готовности груза"};
    if (request.status == models::InquiryStatus::Agreed &&
        (!request.cargo_description.has_value() ||
            userver::utils::text::Trim(request.cargo_description.value()).empty()))
        throw platform::ApiError<400>{"cargo_required", "Перед согласованием опишите груз"};
}

}  // namespace sales::domain
