SELECT
    ROW(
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
    )::public.shipment_v2,
    {sort_key} AS text_key,
    {date_key} AS date_key
FROM shipments
WHERE {where}
ORDER BY {order_by}
LIMIT {limit};
