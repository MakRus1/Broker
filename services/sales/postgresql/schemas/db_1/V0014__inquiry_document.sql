-- Входящий запрос в формате API: одно выражение для чтения и для RETURNING записи.
CREATE FUNCTION sales_inquiry_document(value sales_inquiries) RETURNS JSONB
LANGUAGE SQL STABLE AS $$
    SELECT jsonb_strip_nulls(
        (to_jsonb(value) - 'conversion')
        || jsonb_build_object(
            'converting', value.conversion IS NOT NULL
                AND value.shipment_id IS NULL
                AND value.conversion_error IS NULL
        )
    )
$$;
