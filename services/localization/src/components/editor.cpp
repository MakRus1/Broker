#include <components/editor.hpp>
#include <converters/catalog.hpp>
#include <domain/catalog.hpp>
#include <localization/sql_queries.hpp>
#include <models/editor_catalogs_row.hpp>
#include <models/editor_row.hpp>
#include <platform/db.hpp>
#include <platform/handler_error.hpp>
#include <userver/components/component_context.hpp>
#include <userver/storages/postgres/component.hpp>
#include <userver/storages/postgres/io/json_types.hpp>
#include <userver/storages/postgres/transaction.hpp>

namespace localization {
namespace pg = userver::storages::postgres;
namespace json = userver::formats::json;
template <int Status> using ApiError = platform::http::HandlerError<Status>;

// В транзакции записи версия и каталоги читаются из одного снимка.
models::CatalogEditorState EditorComponent::ReadEditorSnapshot(pg::Transaction& tx,
    const std::string& scope, const json::Value& source,
    const std::optional<models::EditorRow>& editor) const {
    models::CatalogEditorState result;
    result.source = converters::DecodeCatalog(source);
    result.version = 0;
    result.revision = 0;
    if (editor.has_value()) {
        result.version = editor->Version;
        result.revision = editor->Revision;
        if (editor->Draft.has_value())
            result.draft = converters::DecodeCatalog(editor->Draft.value());
    }
    const auto catalogs = tx.Execute(sql::kGetEditorCatalogs, scope)
                              .AsSingleRow<models::EditorCatalogsRow>(pg::kRowTag);
    result.published = converters::DecodeCatalog(catalogs.Published);
    result.inherited = converters::DecodeCatalog(catalogs.Inherited);
    return result;
}

EditorComponent::EditorComponent(const userver::components::ComponentConfig& config,
    const userver::components::ComponentContext& context)
    : ComponentBase(config, context),
      cluster_(context.FindComponent<userver::components::Postgres>("postgres-main").GetCluster()) {
}

models::CatalogEditorState EditorComponent::GetEditorState(
    const models::GetEditorRequest& request) const {
    const auto scope =
        request.organization_id ? userver::utils::ToString(*request.organization_id) : "global";
    auto tx = cluster_->Begin(pg::ClusterHostType::kMaster, platform::db::kReadOnlySnapshot);
    const auto source = tx.Execute(sql::kGetSourceCatalog).AsSingleRow<json::Value>();
    const auto editor =
        tx.Execute(sql::kGetEditor, scope).AsOptionalSingleRow<models::EditorRow>(pg::kRowTag);
    auto result = ReadEditorSnapshot(tx, scope, source, editor);
    tx.Commit();
    return result;
}

models::CatalogEditorState EditorComponent::SaveDraft(
    const models::SaveCatalogRequest& request) const {
    const auto scope =
        request.organization_id ? userver::utils::ToString(*request.organization_id) : "global";
    const auto& catalog = request.catalog;
    if (scope != "global") {
        for (const auto* entries : {&catalog.ru, &catalog.en})
            for (const auto& entry : *entries)
                if (entry.key.starts_with("login.") || entry.key.starts_with("keycloak."))
                    throw platform::ApiError<400>{"global_translation_only",
                        "Переводы входа доступны только в общем каталоге"};
    }

    auto tx = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    tx.Execute(sql::kEnsureEditor, scope);
    const auto row =
        tx.Execute(sql::kLockEditor, scope).AsSingleRow<models::EditorRow>(pg::kRowTag);
    if (row.Version != request.version)
        throw platform::ApiError<409>{
            "catalog_changed", "Переводы изменены. Обновите редактор перед сохранением"};

    const auto source = tx.Execute(sql::kGetSourceCatalog).AsSingleRow<json::Value>();
    const auto encoded = domain::ValidateAndEncodeCatalog(catalog, source);
    const auto saved = tx.Execute(sql::kSaveEditor, row.Scope, encoded)
                           .AsSingleRow<models::EditorRow>(pg::kRowTag);

    auto result = ReadEditorSnapshot(tx, scope, source, saved);
    tx.Commit();
    return result;
}

models::CatalogEditorState EditorComponent::PublishDraft(
    const models::PublishCatalogRequest& request) const {
    const auto scope =
        request.organization_id ? userver::utils::ToString(*request.organization_id) : "global";
    auto tx = cluster_->Begin(pg::ClusterHostType::kMaster, pg::TransactionOptions{});
    tx.Execute(sql::kEnsureEditor, scope);
    const auto row =
        tx.Execute(sql::kLockEditor, scope).AsSingleRow<models::EditorRow>(pg::kRowTag);
    if (row.Version != request.version)
        throw platform::ApiError<409>{
            "catalog_changed", "Переводы изменены. Обновите редактор перед сохранением"};
    if (!row.Draft.has_value())
        throw platform::ApiError<409>{"draft_required", "Нет черновика для публикации"};

    // Исходные тексты могли обновиться после сохранения черновика.
    const auto source = tx.Execute(sql::kGetSourceCatalog).AsSingleRow<json::Value>();
    const auto valid =
        domain::ValidateAndEncodeCatalog(converters::DecodeCatalog(row.Draft.value()), source);
    for (const auto& locale : {"ru", "en"}) {
        if (scope == "global")
            tx.Execute(sql::kPublishCatalog, locale, valid[locale], row.Revision + 1);
        else
            tx.Execute(
                sql::kPublishOrganizationCatalog, scope, locale, valid[locale], row.Revision + 1);
    }
    const auto published =
        tx.Execute(sql::kPublishEditor, row.Scope).AsSingleRow<models::EditorRow>(pg::kRowTag);

    auto result = ReadEditorSnapshot(tx, scope, source, published);
    tx.Commit();
    return result;
}
}  // namespace localization
