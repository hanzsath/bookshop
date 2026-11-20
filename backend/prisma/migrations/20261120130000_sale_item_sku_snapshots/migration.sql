BEGIN;

ALTER TABLE sale_items
    ADD COLUMN sku_snapshot VARCHAR(60);

UPDATE sale_items AS sale_line
SET sku_snapshot = item.sku
FROM items AS item
WHERE item.id = sale_line.item_id;

ALTER TABLE sale_items
    ALTER COLUMN sku_snapshot SET NOT NULL;

COMMIT;
