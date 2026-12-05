#pragma once
#include <models/container_plan.hpp>

namespace logistics::domain::container_plan {
models::ContainerPlanListResult BuildPlanPage(const ContainerPlanSnapshot& snapshot,
    const std::optional<boost::uuids::uuid>& after, std::int64_t limit);
}  // namespace logistics::domain::container_plan
