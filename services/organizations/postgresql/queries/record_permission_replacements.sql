-- $1 — прежние коды переименованных прав.
-- $2 — новые коды, в том же порядке.
-- Возвращает только пары, которые ещё не переносились.
INSERT INTO permission_replacements (old_code, new_code)
SELECT pair.old_code, pair.new_code
FROM unnest($1::TEXT[], $2::TEXT[]) AS pair(old_code, new_code)
ON CONFLICT (old_code, new_code) DO NOTHING
RETURNING old_code, new_code;
