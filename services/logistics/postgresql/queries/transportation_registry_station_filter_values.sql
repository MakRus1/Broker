-- По индексу организации и станции переходим сразу к следующему UUID.
-- Лимит включает одну запасную строку для курсора. Для выбранных UUID
-- сравниваем все подписи в том же снимке, включая разные названия одной станции.
WITH RECURSIVE stations AS (
    (SELECT {key} AS id, 1 AS position
     FROM route_segment_executions AS local
     WHERE {where}
     ORDER BY id
     LIMIT 1)
    UNION ALL
    SELECT following.id, stations.position + 1
    FROM stations
    CROSS JOIN LATERAL (
        SELECT {key} AS id
        FROM route_segment_executions AS local
        WHERE {where} AND {key} > stations.id
        ORDER BY id
        LIMIT 1
    ) AS following
    WHERE stations.position < {limit}
)
-- Как concat_ws, пропускаем NULL, но сохраняем пустые строки и разделитель.
SELECT stations.id::TEXT AS value,
       (SELECT MIN(COALESCE((station ->> 'name') || ' · ' || (station ->> 'esr_code'),
                            station ->> 'name', station ->> 'esr_code', ''))
        FROM (
            -- OFFSET 0 оставляет извлечение объекта в подзапросе. Иначе планировщик
            -- повторяет длинный путь по JSON для каждой части подписи.
            SELECT local.data -> 'rail' -> '{value_source}' AS station
            FROM route_segment_executions AS local
            WHERE {where} AND {key} = stations.id
            OFFSET 0
        ) AS matches) AS label
FROM stations
ORDER BY stations.id;
