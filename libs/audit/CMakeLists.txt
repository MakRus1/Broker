add_library(broker_audit STATIC src/audit.cpp)
target_include_directories(broker_audit PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
target_link_libraries(broker_audit PUBLIC broker_common broker_auth userver::postgresql)
userver_add_sql_library(broker_audit_sql
    NAMESPACE platform_audit_sql
    SOURCE_DIR postgresql/queries
    OUTPUT_DIR ${CMAKE_CURRENT_BINARY_DIR}/generated_sql
    SQL_FILES *.sql)
target_link_libraries(broker_audit PRIVATE broker_audit_sql)
