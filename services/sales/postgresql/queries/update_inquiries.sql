-- $1 — организация.
-- $2 — данные входящего запроса в JSON.
-- $3 — ожидаемая редакция.
UPDATE sales_inquiries AS target
SET contact_id = value.contact_id,
    manager_subject = value.manager_subject,
    status = value.status,
    cargo_description = value.cargo_description,
    incoterms = value.incoterms,
    carriage_terms = value.carriage_terms,
    loading = value.loading,
    delivery_city = value.delivery_city,
    delivery_country = value.delivery_country,
    delivery_address = value.delivery_address,
    ready_date = value.ready_date,
    desired_delivery_date = value.desired_delivery_date,
    note = value.note,
    planned_containers = COALESCE(value.planned_containers, target.planned_containers),
    route_segments = value.route_segments,
    accepted_proposal_id = NULL,
    accepted_proposal_revision = NULL,
    conversion = NULL,
    conversion_error = NULL,
    revision = target.revision + 1
FROM jsonb_to_record($2::JSONB) AS value (
    id UUID,
    customer_id UUID,
    contact_id UUID,
    manager_subject TEXT,
    status TEXT,
    cargo_description TEXT,
    incoterms TEXT,
    carriage_terms TEXT,
    loading TEXT,
    delivery_city TEXT,
    delivery_country TEXT,
    delivery_address TEXT,
    ready_date DATE,
    desired_delivery_date DATE,
    note TEXT,
    planned_containers sales_planned_container_v1[],
    route_segments JSONB
)
WHERE target.organization_id = $1::UUID
    AND target.id = value.id
    AND target.customer_id = value.customer_id
    AND target.revision = $3
    AND target.revision < 9223372036854775807
    AND target.shipment_id IS NULL
    AND (target.conversion IS NULL OR target.conversion_error IS NOT NULL)
RETURNING sales_inquiry_document(target);
