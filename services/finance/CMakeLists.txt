project(finance CXX)

include("${CMAKE_SOURCE_DIR}/cmake/OpenApiCodegen.cmake")
broker_openapi_generate("${CMAKE_CURRENT_SOURCE_DIR}")

add_library(
    ${PROJECT_NAME}_objs OBJECT
    src/components/document_parties.cpp
    src/components/financial_history.cpp
    src/converters/cbr_exchange_rates.cpp
    src/components/exchange_rates.cpp
    src/components/financial_labels.cpp
    src/components/service_charges.cpp
    src/components/invoices.cpp
    src/components/payments.cpp
    src/components/settings.cpp
    src/components/settlements.cpp
    src/domain/invoice.cpp
    src/domain/payment.cpp
    src/storage/exchange_rates.cpp
    src/storage/financial_labels.cpp
    src/storage/history.cpp
    src/storage/invoice_prints.cpp
    src/storage/invoices.cpp
    src/storage/payments.cpp
    src/storage/service_charges.cpp
    src/storage/settlements.cpp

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
    add_executable(${PROJECT_NAME}_unittest tests/unit/invoice_test.cpp tests/unit/payment_test.cpp)
    target_link_libraries(${PROJECT_NAME}_unittest PRIVATE ${PROJECT_NAME}_objs userver::utest)
    broker_openapi_apply(${PROJECT_NAME}_unittest)
    add_google_tests(${PROJECT_NAME}_unittest)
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
