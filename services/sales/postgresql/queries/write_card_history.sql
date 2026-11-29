-- $1 — организация.
-- $2 — идентификатор карточки работы с клиентом.
-- $3 — номер записываемой редакции.
-- $4 — идентификатор автора изменения.
-- $5 — снимок записываемой редакции в JSON.
INSERT INTO sales_history (organization_id, entity, id, revision, actor, snapshot)
VALUES ($1::UUID, 'cards', $2::UUID, $3, $4, $5::JSONB);
