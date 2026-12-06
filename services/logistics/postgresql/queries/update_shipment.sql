-- $1 — организация.
-- $2 — идентификатор поставки.
-- $3 — ожидаемая редакция.
-- $4 — данные карточки поставки.
UPDATE shipments AS s
SET
    number = card.number,
    customer_id = card.customer_id,
    reference = card.reference,
    customer_booking_number = card.customer_booking_number,
    shipment_date = card.shipment_date,
    recipient_id = card.recipient_id,
    logist = card.logist,
    cargo_description = card.cargo_description,
    status = card.status,
    incoterms = card.incoterms,
    carriage_terms = card.carriage_terms,
    loading = card.loading,
    delivery_city = card.delivery_city,
    delivery_country = card.delivery_country,
    delivery_address = card.delivery_address,
    revision = s.revision + 1
FROM (SELECT ($4::public.shipment_data_v2).*) AS card
WHERE s.organization_id = $1::UUID AND s.id = $2::UUID AND s.revision = $3
RETURNING s.id;
