#pragma once
#include <components/catalog.hpp>
#include <components/editor.hpp>
#include <components/sources.hpp>

#include <manifest/deps.hpp>
#include <userver/components/component_context.hpp>

namespace localization {

// Ручные зависимости; кластер, клиенты и конфиги добавляет manifest::Deps.
struct Components {
    CatalogComponent* catalog;
    EditorComponent* editor;
    SourcesComponent* sources;
};

using Deps = manifest::Deps<Components>;

inline Deps ResolveDeps(const userver::components::ComponentContext& component_context) {
    return manifest::Resolve(component_context,
        Components{
            .catalog = &component_context.FindComponent<CatalogComponent>(),
            .editor = &component_context.FindComponent<EditorComponent>(),
            .sources = &component_context.FindComponent<SourcesComponent>(),
        });
}

}  // namespace localization
