project(logistics CXX)

include("${CMAKE_SOURCE_DIR}/cmake/OpenApiCodegen.cmake")
broker_openapi_generate("${CMAKE_CURRENT_SOURCE_DIR}")

add_library(
    ${PROJECT_NAME}_objs OBJECT
    src/components/actual_changes.cpp
    src/components/actuals.cpp
    src/components/cargo_suggestions.cpp
    src/components/cargo_suggestions_cleanup.cpp
    src/components/container_plan.cpp
    src/components/container_plan_calculation.cpp
    src/components/dictionaries_cache.cpp
    src/components/inherited_route.cpp
    src/components/rail_route.cpp
    src/components/road_route.cpp
    src/components/route_dates.cpp
    src/components/route_details.cpp
    src/components/route_integrations.cpp
    src/components/route_validation.cpp
    src/components/routes.cpp
    src/components/settings.cpp
    src/components/shipment_registry.cpp
    src/components/shipment_routes.cpp
    src/components/shipments.cpp
    src/components/transportation_registry.cpp
    src/components/transportations.cpp
    src/domain/shipment_card.cpp
    ${OPENAPI_GEN_SRCS}
)
target_link_libraries(
    ${PROJECT_NAME}_objs
    PUBLIC userver::core userver::otlp
)

broker_service_manifest()
broker_openapi_apply(${PROJECT_NAME}_objs)
target_compile_definitions(${PROJECT_NAME}_objs PUBLIC BROKER_VERSION="${CMAKE_PROJECT_VERSION}")


add_executable(${PROJECT_NAME} src/main.cpp)
target_link_libraries(${PROJECT_NAME} PRIVATE ${PROJECT_NAME}_objs)
if(OPENAPI_VIEW_SRCS)
    target_sources(${PROJECT_NAME} PRIVATE ${OPENAPI_VIEW_SRCS})
    broker_openapi_apply(${PROJECT_NAME})
endif()

if(BUILD_TESTING)
    userver_testsuite_add_simple(CONFIG_PATH "${OPENAPI_STATIC_CONFIG}")
    add_executable(logistics_unittest tests/unit/dictionaries_test.cpp tests/unit/registry_query_test.cpp
        tests/unit/route_dates_test.cpp)
    target_link_libraries(logistics_unittest PRIVATE ${PROJECT_NAME}_objs userver::utest)
    broker_openapi_apply(logistics_unittest)
    add_google_tests(logistics_unittest)
endif()

include(GNUInstallDirs)

if(DEFINED ENV{PREFIX})
    message(STATUS "Set install prefix: $ENV{PREFIX}")
    file(TO_CMAKE_PATH "$ENV{PREFIX}" PREFIX_PATH)
    set(CMAKE_INSTALL_PREFIX "${PREFIX_PATH}")
endif()

file(GLOB CONFIGS_FILES ${CMAKE_CURRENT_SOURCE_DIR}/configs/config_vars*.yaml ${CMAKE_CURRENT_SOURCE_DIR}/configs/*.json)
list(APPEND CONFIGS_FILES "${OPENAPI_STATIC_CONFIG}")

install(
    TARGETS ${PROJECT_NAME}
    DESTINATION ${CMAKE_INSTALL_BINDIR}
    COMPONENT ${PROJECT_NAME}
)
install(
    FILES ${CONFIGS_FILES}
    DESTINATION ${CMAKE_INSTALL_SYSCONFDIR}/${PROJECT_NAME}
    COMPONENT ${PROJECT_NAME}
)
