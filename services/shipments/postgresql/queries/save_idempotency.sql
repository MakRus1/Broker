-- $1 — организация.
-- $2 — действие, в пределах которого действует ключ.
-- $3 — ключ идемпотентности, занятый claim_idempotency в этой же транзакции.
-- $4 — сохранённый результат запроса.
UPDATE idempotent_results
SET result = $4::JSONB
WHERE organization_id = $1::UUID AND action = $2 AND key = $3;
