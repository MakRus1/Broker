-- Текст проверяется один раз для каждого варианта станции в организации.
-- Один ID может иметь несколько подписей. Выбираем минимальную только среди совпавших.
WITH stations AS MATERIALIZED (
    SELECT DISTINCT data -> 'rail' -> $2::TEXT AS station
    FROM route_segment_executions
    WHERE organization_id = $1::UUID AND data ? 'rail'
      -- Если станций нет, проверка по индексу позволяет пропустить чтение фактов.
      AND EXISTS (
          SELECT 1
          FROM route_segment_executions AS present
          WHERE present.organization_id = $1::UUID
            AND (present.data #>> ARRAY['rail', $2::TEXT, 'id'])::UUID IS NOT NULL
      )
), candidates AS (
    SELECT (station ->> 'id')::UUID AS station_id,
           concat_ws(' · ', station ->> 'name', station ->> 'esr_code') AS label
    FROM stations
)
SELECT station_id::TEXT AS value, MIN(label) AS label
FROM candidates
WHERE station_id IS NOT NULL
  AND lower(label COLLATE "und-x-icu") COLLATE "C" LIKE $3::TEXT
  AND ($4::UUID IS NULL OR station_id > $4::UUID)
GROUP BY station_id
ORDER BY station_id
LIMIT $5::INTEGER;
