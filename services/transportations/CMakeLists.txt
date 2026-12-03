project(transportations CXX)

include("${CMAKE_SOURCE_DIR}/cmake/OpenApiCodegen.cmake")
broker_openapi_generate("${CMAKE_CURRENT_SOURCE_DIR}")

add_library(
    ${PROJECT_NAME}_objs OBJECT
    src/components/transportation_registry.cpp
    src/components/transportations.cpp
    src/components/routes.cpp
    src/components/actuals.cpp
    src/components/route_integrations.cpp
    src/components/inherited_route.cpp
    src/components/actual_changes.cpp
    src/components/route_dates.cpp
    src/components/route_validation.cpp
    src/components/rail_route.cpp
    src/components/road_route.cpp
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
    add_executable(transportations_unittest tests/unit/registry_query_test.cpp tests/unit/route_dates_test.cpp
        tests/unit/history_changes_test.cpp)
    target_link_libraries(transportations_unittest PRIVATE ${PROJECT_NAME}_objs userver::utest)
    broker_openapi_apply(transportations_unittest)
    add_google_tests(transportations_unittest)
    add_executable(transportations_registry_query_dump EXCLUDE_FROM_ALL tests/unit/registry_query_dump.cpp)
    target_link_libraries(transportations_registry_query_dump PRIVATE ${PROJECT_NAME}_objs)
    broker_openapi_apply(transportations_registry_query_dump)
    userver_testsuite_add_simple(CONFIG_PATH "${OPENAPI_STATIC_CONFIG}")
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
