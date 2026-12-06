-- Стандартный журнал изменений v2. Источник: libs/audit/postgresql/schema.sql.
-- Сгенерированная миграция остаётся неизменной после применения.
CREATE TABLE change_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organization_id UUID NOT NULL,
    entity TEXT NOT NULL,
    entity_id UUID NOT NULL,
    revision BIGINT NOT NULL,
    action TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    request JSONB NOT NULL,
    snapshot JSONB NOT NULL,
    -- Сущности, в историю которых тоже попадает запись (см. Record, related).
    related_ids UUID[] NOT NULL DEFAULT '{}',
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX change_log_entity_idx ON change_log (organization_id, entity, entity_id, id);
CREATE INDEX change_log_related_idx ON change_log USING GIN (related_ids);
