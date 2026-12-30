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
SELECT stations.id::TEXT AS value,
       (SELECT COALESCE(MIN(({label})::TEXT), '')
        FROM route_segment_executions AS local
        WHERE {where} AND {key} = stations.id) AS label
FROM stations
ORDER BY stations.id;
