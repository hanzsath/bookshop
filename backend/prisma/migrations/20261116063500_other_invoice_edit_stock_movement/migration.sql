BEGIN;

ALTER TABLE stock_movements
DROP CONSTRAINT stock_movements_reason_check;

ALTER TABLE stock_movements
ADD CONSTRAINT stock_movements_reason_check
CHECK (
    reason IN (
        'opening_stock',
        'purchase',
        'return',
        'sale',
        'void_reversal',
        'adjustment',
        'sale_edit',
        'other_invoice_edit'
    )
);

COMMIT;
