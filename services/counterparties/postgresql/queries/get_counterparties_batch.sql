-- $1 — организация, $2 — до 100 идентификаторов контрагентов.
SELECT id, name, archived
FROM counterparties
WHERE organization_id = $1::UUID AND id = ANY($2::UUID[]);
