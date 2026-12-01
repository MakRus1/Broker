-- Изменения плановых позиций показываются в истории поставки: запись позиции связывается
-- с её поставкой через related_ids. Старые записи связываются по снимку позиции.
UPDATE change_log
SET related_ids = ARRAY[(snapshot->>'shipment_id')::UUID]
WHERE entity = 'shipment_item'
  AND related_ids = '{}'
  AND snapshot ? 'shipment_id';
