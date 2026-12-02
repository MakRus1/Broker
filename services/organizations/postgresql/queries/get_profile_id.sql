-- $1 — issuer токена пользователя.
-- $2 — subject пользователя.
-- Профиль человека: ключ сотрудника в журнале изменений.
SELECT profile_id FROM user_identities WHERE issuer = $1 AND subject = $2;
