-- $1 — сколько дней удалённое право хранится в назначениях.
SELECT code
FROM permissions
WHERE removed_at < now() - make_interval(days => $1::INT)
ORDER BY code
FOR UPDATE;
