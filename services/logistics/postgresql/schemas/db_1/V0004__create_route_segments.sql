-- Маршрут поставки и исполнение его участков перевозками.
-- Участки (план, общие данные моря и авиа) хранятся только у поставки. Перевозка хранит
-- исполнение участка: свои данные по нему. Склейки копий и блокировок больше нет: удалить
-- участок с исполнением или сменить ему тип не даёт внешний ключ.

CREATE TABLE route_segments (
    organization_id UUID NOT NULL,
    shipment_id UUID NOT NULL,
    id UUID NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    type TEXT NOT NULL,
    plan public.route_plan_v1,
    sea public.sea_details_v1,
    air public.air_details_v1,
    PRIMARY KEY (organization_id, shipment_id, id),
    -- Цель ключа исполнения: исполнение относится к участку определённого типа.
    UNIQUE (organization_id, shipment_id, id, type),
    -- Порядок переписывается одной командой, поэтому проверяется в конце транзакции.
    CONSTRAINT route_segments_position_key UNIQUE (organization_id, shipment_id, position)
        DEFERRABLE INITIALLY DEFERRED,
    CHECK (sea IS NULL OR type = 'sea'),
    CHECK (air IS NULL OR type = 'air'),
    FOREIGN KEY (organization_id, shipment_id) REFERENCES shipments (organization_id, id) ON DELETE RESTRICT
);

-- Цель ключа исполнения: перевозка обязана принадлежать поставке участка.
ALTER TABLE transportations ADD CONSTRAINT transportations_shipment_key UNIQUE (organization_id, shipment_id, id);
DROP INDEX transportations_shipment_idx;

-- Исполнение участка перевозкой: исполнитель, факты и детали ЖД, международного авто
-- и вывоза. Строка есть, только пока в ней есть данные.
CREATE TABLE route_segment_executions (
    organization_id UUID NOT NULL,
    shipment_id UUID NOT NULL,
    transportation_id UUID NOT NULL,
    segment_id UUID NOT NULL,
    type TEXT NOT NULL,
    data JSONB NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data <> '{}'::JSONB),
    PRIMARY KEY (organization_id, transportation_id, segment_id),
    CHECK (NOT data ? 'rail' OR type IN ('rail', 'international_rail')),
    CHECK (NOT data ? 'international_road' OR type = 'international_road'),
    CHECK (NOT data ? 'pickup' OR type IN ('road', 'pickup')),
    CHECK (NOT data ? 'sea_unloading_date' OR type = 'sea'),
    CONSTRAINT route_segment_executions_transportation_fkey
        FOREIGN KEY (organization_id, shipment_id, transportation_id)
        REFERENCES transportations (organization_id, shipment_id, id) ON DELETE RESTRICT,
    CONSTRAINT route_segment_executions_segment_fkey
        FOREIGN KEY (organization_id, shipment_id, segment_id, type)
        REFERENCES route_segments (organization_id, shipment_id, id, type) ON DELETE RESTRICT
);

CREATE INDEX route_segment_executions_segment_idx
    ON route_segment_executions (organization_id, shipment_id, segment_id, type);
CREATE INDEX route_segment_executions_origin_station_idx
    ON route_segment_executions (organization_id, ((data #>> '{rail,origin_station,id}')::UUID));
CREATE INDEX route_segment_executions_destination_station_idx
    ON route_segment_executions (organization_id, ((data #>> '{rail,destination_station,id}')::UUID));

-- Перенос маршрутов поставок.
INSERT INTO route_segments (organization_id, shipment_id, id, position, type, plan, sea, air)
SELECT shipment.organization_id, shipment.id, segment.id, (segment.ordinal - 1)::INTEGER, segment.type,
    segment.plan, CASE WHEN segment.type = 'sea' THEN segment.sea END,
    CASE WHEN segment.type = 'air' THEN segment.air END
FROM shipments AS shipment
CROSS JOIN LATERAL unnest(shipment.route_segments) WITH ORDINALITY AS segment(id, type, sea, air, plan, ordinal);

-- Перенос данных перевозок по участкам, которые есть в маршруте поставки. Поля плана
-- и признаки наследования остаются только у участка.
INSERT INTO route_segment_executions (organization_id, shipment_id, transportation_id, segment_id, type, data)
SELECT transportation.organization_id, transportation.shipment_id, transportation.id, segment.id, segment.type,
    execution.data
FROM transportations AS transportation
CROSS JOIN LATERAL jsonb_array_elements(transportation.route_segments) AS local(document)
JOIN route_segments AS segment
    ON segment.organization_id = transportation.organization_id
   AND segment.shipment_id = transportation.shipment_id
   AND segment.id = (local.document ->> 'id')::UUID
CROSS JOIN LATERAL (
    SELECT jsonb_strip_nulls(local.document
        - ARRAY['id', 'mode', 'origin', 'destination', 'planned_departure_at', 'planned_arrival_at',
            'inherited', 'plan', 'sea', 'air']
        - CASE WHEN segment.type IN ('rail', 'international_rail') THEN ARRAY[]::TEXT[] ELSE ARRAY['rail'] END
        - CASE WHEN segment.type = 'international_road' THEN ARRAY[]::TEXT[] ELSE ARRAY['international_road'] END
        - CASE WHEN segment.type IN ('road', 'pickup') THEN ARRAY[]::TEXT[] ELSE ARRAY['pickup'] END
        - CASE WHEN segment.type = 'sea' THEN ARRAY[]::TEXT[] ELSE ARRAY['sea_unloading_date'] END) AS data
) AS execution
WHERE execution.data <> '{}'::JSONB;

DROP INDEX transportations_origin_station_ids_idx;
DROP INDEX transportations_destination_station_ids_idx;
DROP FUNCTION public.transportation_route_station_ids(JSONB, TEXT);
ALTER TABLE transportations DROP COLUMN route_segments;
ALTER TABLE shipments DROP COLUMN route_segments;

-- Маршрут поставки в порядке следования.
CREATE FUNCTION public.shipment_route(organization UUID, shipment UUID)
    RETURNS public.shipment_route_segment_v1[]
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT COALESCE(array_agg(ROW(segment.id, segment.type, segment.sea, segment.air, segment.plan)
        ::public.shipment_route_segment_v1 ORDER BY segment.position), '{}')
    FROM public.route_segments AS segment
    WHERE segment.organization_id = organization AND segment.shipment_id = shipment;
$$;

-- Участок маршрута поставки и исполнение его перевозкой.
CREATE TYPE public.transportation_route_segment_v1 AS (
    segment public.shipment_route_segment_v1,
    execution JSONB
);

-- Маршрут перевозки: участки поставки по порядку и исполнение этой перевозки.
CREATE FUNCTION public.transportation_route(organization UUID, shipment UUID, transportation UUID)
    RETURNS public.transportation_route_segment_v1[]
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
    SELECT COALESCE(array_agg(ROW(
        ROW(segment.id, segment.type, segment.sea, segment.air, segment.plan)::public.shipment_route_segment_v1,
        execution.data)::public.transportation_route_segment_v1 ORDER BY segment.position), '{}')
    FROM public.route_segments AS segment
    LEFT JOIN public.route_segment_executions AS execution
        ON execution.organization_id = segment.organization_id
       AND execution.transportation_id = transportation
       AND execution.segment_id = segment.id
    WHERE segment.organization_id = organization AND segment.shipment_id = shipment;
$$;

-- Перевозка вместе с маршрутом и условиями перевозки поставки.
DROP TYPE public.transportation_v1;
CREATE TYPE public.transportation_v1 AS (
    id UUID,
    revision BIGINT,
    shipment_id UUID,
    item_id UUID,
    container_type_code TEXT,
    container_ownership TEXT,
    container_number TEXT,
    type TEXT,
    hazardous BOOLEAN,
    container_iso_code TEXT,
    incoterms TEXT,
    carriage_terms TEXT,
    loading TEXT,
    route_segments public.transportation_route_segment_v1[]
);
