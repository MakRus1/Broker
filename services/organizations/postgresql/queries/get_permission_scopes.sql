-- $1 — коды прав.
-- Область уже известных прав, включая удалённые, но ещё не очищенные.
SELECT code, scope FROM permissions WHERE code = ANY($1::TEXT[]) ORDER BY code;
