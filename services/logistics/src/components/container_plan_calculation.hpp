#pragma once
#include <models/container_plan.hpp>

namespace logistics::container_plan {
models::ContainerPlanListResult BuildPlanPage(const ContainerPlanSnapshot& snapshot,
    const std::optional<boost::uuids::uuid>& after, std::int64_t limit);
}  // namespace logistics::container_plan
