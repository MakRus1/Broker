-- $1 — организация.
-- $2 — идентификатор поставки.
SELECT ROW(
    id,
    revision,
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
    delivery_address,
    public.shipment_route(organization_id, id)
)::public.shipment_v2
FROM shipments
WHERE organization_id = $1::UUID AND id = $2::UUID;
