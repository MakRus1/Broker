-- $1 — организация.
-- $2 — вид сущности.
-- $3 — идентификатор сущности.
-- $4 — редакция после изменения (NULL, если у сущности нет редакций).
-- $5 — действие.
-- $6 — идентификатор инициатора (issuer#subject).
-- $7 — имя инициатора.
-- $8 — запрос, вызвавший изменение.
-- $9 — состояние сущности после изменения.
-- $10 — связанные сущности, в историю которых тоже попадает запись.
INSERT INTO change_log (
    organization_id, entity, entity_id, revision, action, actor, actor_name, request, snapshot,
    related_ids
)
VALUES (
    $1::UUID, $2::TEXT, $3::UUID, $4::BIGINT, $5::TEXT, $6::TEXT, $7::TEXT, $8::JSONB, $9::JSONB,
    $10::UUID[]
);
