BEGIN;

ALTER TABLE public.inventory
    DROP CONSTRAINT IF EXISTS inventory_quantity_check;

ALTER TABLE public.stock_movements
    DROP CONSTRAINT IF EXISTS stock_movements_reason_check;

ALTER TABLE public.stock_movements
    ADD CONSTRAINT stock_movements_reason_check
    CHECK (
        reason IN ('opening_stock', 'purchase', 'return', 'sale', 'void_reversal', 'adjustment')
    );

COMMIT;