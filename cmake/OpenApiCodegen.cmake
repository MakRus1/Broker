# Конфигурация вычисляет имена файлов; сборка пишет только в свой каталог.
function(broker_openapi_generate SERVICE_DIR)
    set(gen "${CMAKE_SOURCE_DIR}/scripts/openapi_gen/generate.py")
    file(GLOB_RECURSE specs CONFIGURE_DEPENDS "${SERVICE_DIR}/docs/api/*.yaml" "${SERVICE_DIR}/docs/api/*.json" "${SERVICE_DIR}/docs/api/*.yml" "${SERVICE_DIR}/docs/components/*.yaml" "${SERVICE_DIR}/docs/components/*.yml" "${SERVICE_DIR}/docs/components/*.json" "${CMAKE_SOURCE_DIR}/schemas/openapi/*.yaml")
    file(GLOB_RECURSE config_schemas CONFIGURE_DEPENDS "${CMAKE_SOURCE_DIR}/schemas/configs/*.yaml" "${CMAKE_SOURCE_DIR}/schemas/config_contexts/*.yaml")
    list(APPEND specs ${config_schemas})
    file(GLOB permission_schemas CONFIGURE_DEPENDS "${CMAKE_SOURCE_DIR}/services/*/permissions.yaml")
    # Доверенные клиенты служебных прав берутся из service_accounts всех сервисов.
    file(GLOB service_manifests CONFIGURE_DEPENDS "${CMAKE_SOURCE_DIR}/services/*/service.yaml")
    file(GLOB generator_files CONFIGURE_DEPENDS "${CMAKE_SOURCE_DIR}/scripts/openapi_gen/*.py")
    # Генератор проверяет только наличие view-файлов, их содержимое не читает. Появление и
    # удаление view отслеживает glob view_sources ниже, поэтому правка view.cpp не запускает
    # ни реконфигурацию CMake, ни генерацию.
    file(GLOB service_deps CONFIGURE_DEPENDS "${SERVICE_DIR}/src/deps.hpp")
    file(GLOB service_manifest CONFIGURE_DEPENDS "${SERVICE_DIR}/service.yaml")
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${service_manifest} "${CMAKE_SOURCE_DIR}/.clang-format" ${specs} ${generator_files})
    # Клиенты зависят от контрактов, без связей между executable-targets.
    execute_process(COMMAND "${Python3_EXECUTABLE}" "${CMAKE_SOURCE_DIR}/scripts/openapi_gen/client_dependencies.py" "${SERVICE_DIR}"
        OUTPUT_VARIABLE client_specs RESULT_VARIABLE client_result ERROR_VARIABLE client_error OUTPUT_STRIP_TRAILING_WHITESPACE)
    if(NOT client_result EQUAL 0)
        message(FATAL_ERROR "HTTP clients: ${client_error}")
    endif()
    string(REPLACE "\n" ";" client_specs "${client_specs}")
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${client_specs})
    set(out "${CMAKE_CURRENT_BINARY_DIR}/generated")
    execute_process(COMMAND "${Python3_EXECUTABLE}" "${gen}" --service-dir "${SERVICE_DIR}" --list-outputs
        OUTPUT_VARIABLE names RESULT_VARIABLE result ERROR_VARIABLE error OUTPUT_STRIP_TRAILING_WHITESPACE)
    if(NOT result EQUAL 0)
        message(FATAL_ERROR "OpenAPI: ${error}")
    endif()
    string(REPLACE "\n" ";" names "${names}")
    set(generated)
    set(sources)
    foreach(name IN LISTS names)
        list(APPEND generated "${out}/${name}")
        if(name MATCHES "\\.cpp$")
            list(APPEND sources "${out}/${name}")
        endif()
    endforeach()
    add_custom_command(OUTPUT ${generated}
        COMMAND "${Python3_EXECUTABLE}" "${gen}" --service-dir "${SERVICE_DIR}" --check
        COMMAND "${Python3_EXECUTABLE}" "${gen}" --service-dir "${SERVICE_DIR}" --output-dir "${out}"
        DEPENDS ${permission_schemas} ${service_manifests} ${service_manifest} ${client_specs} "${CMAKE_SOURCE_DIR}/.clang-format" ${specs} ${generator_files} ${service_deps} "${SERVICE_DIR}/configs/static_config.yaml"
        VERBATIM)
    add_custom_target(${PROJECT_NAME}_codegen DEPENDS ${generated})
    file(GLOB_RECURSE view_sources CONFIGURE_DEPENDS "${SERVICE_DIR}/src/views/*.cpp")
    set(OPENAPI_GEN_SRCS "${sources}" PARENT_SCOPE)
    set(OPENAPI_VIEW_SRCS "${view_sources}" PARENT_SCOPE)
    set(OPENAPI_INCLUDE_DIR "${out}/include" PARENT_SCOPE)
    set(OPENAPI_STATIC_CONFIG "${out}/static_config.yaml" PARENT_SCOPE)
endfunction()
# Библиотеки, SQL и protobuf из service.yaml; вызывается после add_library(${PROJECT_NAME}_objs).
function(broker_service_manifest)
    execute_process(COMMAND "${Python3_EXECUTABLE}" "${CMAKE_SOURCE_DIR}/scripts/openapi_gen/generate.py" --service-dir "${CMAKE_CURRENT_SOURCE_DIR}" --cmake
        OUTPUT_VARIABLE manifest RESULT_VARIABLE result ERROR_VARIABLE error)
    if(NOT result EQUAL 0)
        message(FATAL_ERROR "service.yaml: ${error}")
    endif()
    file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/service_manifest.cmake" "${manifest}")
    include("${CMAKE_CURRENT_BINARY_DIR}/service_manifest.cmake")
endfunction()
function(broker_openapi_apply TARGET)
    target_include_directories(${TARGET} PUBLIC "${OPENAPI_INCLUDE_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/src")
    add_dependencies(${TARGET} ${PROJECT_NAME}_codegen)
endfunction()
