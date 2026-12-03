#pragma once
#include <components/catalog.hpp>
#include <components/editor.hpp>
#include <components/sources.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace localization {

struct Deps : manifest::Deps {
    CatalogComponent* catalog;
    EditorComponent* editor;
    SourcesComponent* sources;
};

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return Deps{
        manifest::ResolveDeps(component_context),
        &component_context.FindComponent<CatalogComponent>(),
        &component_context.FindComponent<EditorComponent>(),
        &component_context.FindComponent<SourcesComponent>(),

    };
}

}  // namespace localization
