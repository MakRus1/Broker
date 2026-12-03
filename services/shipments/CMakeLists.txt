project(shipments CXX)

include("${CMAKE_SOURCE_DIR}/cmake/OpenApiCodegen.cmake")
broker_openapi_generate("${CMAKE_CURRENT_SOURCE_DIR}")

add_library(
    ${PROJECT_NAME}_objs OBJECT
    src/components/shipments.cpp
    src/domain/shipment_card.cpp
    src/components/shipment_routes.cpp
    src/components/route_details.cpp
    src/components/shipment_registry.cpp
    src/components/settings.cpp
    src/components/dictionaries_cache.cpp
    src/components/container_plan_calculation.cpp
    src/components/container_plan.cpp
    src/components/transportation_operations.cpp
    src/components/cargo_suggestions.cpp
    src/components/transportation_dispatcher.cpp
    src/components/cargo_suggestions_cleanup.cpp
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
    add_executable(shipments_registry_query_dump EXCLUDE_FROM_ALL tests/unit/registry_query_dump.cpp)
    target_link_libraries(shipments_registry_query_dump PRIVATE ${PROJECT_NAME}_objs)
    broker_openapi_apply(shipments_registry_query_dump)
    userver_testsuite_add_simple(CONFIG_PATH "${OPENAPI_STATIC_CONFIG}")
    add_executable(shipments_unittest tests/unit/date_validation_test.cpp tests/unit/dictionaries_test.cpp tests/unit/outbox_test.cpp)
    target_include_directories(shipments_unittest PRIVATE src)
    target_link_libraries(shipments_unittest PRIVATE broker_common broker_outbox userver::utest)
    add_google_tests(shipments_unittest)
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
