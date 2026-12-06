-- $1 — организация.
-- $2 — данные карточки поставки.
INSERT INTO shipments (
    organization_id,
    number,
    customer_id,
    reference,
    customer_booking_number,
    shipment_date,
    recipient_id,
    logist,
    cargo_description,
    status,
    incoterms,
    carriage_terms,
    loading,
    delivery_city,
    delivery_country,
    delivery_address
)
SELECT
    $1::UUID,
    card.number,
    card.customer_id,
    card.reference,
    card.customer_booking_number,
    card.shipment_date,
    card.recipient_id,
    card.logist,
    card.cargo_description,
    card.status,
    card.incoterms,
    card.carriage_terms,
    card.loading,
    card.delivery_city,
    card.delivery_country,
    card.delivery_address
FROM (SELECT ($2::public.shipment_data_v2).*) AS card
RETURNING id;
