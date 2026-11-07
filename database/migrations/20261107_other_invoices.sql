
-- Migration: Others Billing
-- File: 20261107_other_invoices.sql
--
-- Adds a separate invoice system for non-student customers.
--
-- Important:
--   * Existing student billing tables and records are not modified.
--   * Existing item prices and inventory quantities are not modified.
--   * Student billing eligibility defaults to TRUE for existing items.
--   * Others invoices use existing stock movement reasons:
--       sale          - stock deduction
--       void_reversal - stock restoration when an invoice is voided
--   * Stock movement reference_id identifies the related invoice.
--
-- Apply manually after taking and verifying a database backup.
-- Do not use Prisma db push against production.

BEGIN;

-- ============================================================
-- 1. ITEM BILLING ELIGIBILITY
-- ============================================================

ALTER TABLE public.items
    ADD COLUMN student_billing_enabled BOOLEAN NOT NULL DEFAULT TRUE;


-- ============================================================
-- 2. OTHERS INVOICE NUMBER COUNTERS
-- ============================================================

CREATE TABLE public.other_invoice_counters (
    prefix VARCHAR(10) PRIMARY KEY
        CHECK (prefix ~ '^[A-Z0-9]{1,10}$'),

    last_number BIGINT NOT NULL DEFAULT 0
        CHECK (last_number >= 0),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 3. OTHERS INVOICES
-- ============================================================

CREATE TABLE public.other_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_number VARCHAR(40) NOT NULL UNIQUE
        CHECK (
            invoice_number ~ '^INV-[A-Z0-9]{1,10}-[0-9]{4,}$'
        ),

    -- Customer information
    customer_name VARCHAR(200),
    outlet_address TEXT,
    customer_phone VARCHAR(30),

    -- Manually selected invoice date
    invoice_date DATE NOT NULL,

    -- Financial information
    subtotal NUMERIC(12, 2) NOT NULL
        CHECK (subtotal >= 0),

    discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0
        CHECK (discount_percent BETWEEN 0 AND 100),

    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (
            discount_amount >= 0
            AND discount_amount <= subtotal
        ),

    packing_charge NUMERIC(12, 2) NOT NULL DEFAULT 0
        CHECK (packing_charge >= 0),

    grand_total NUMERIC(12, 2) NOT NULL
        CHECK (grand_total >= 0),

    -- Invoice status
    status VARCHAR(20) NOT NULL DEFAULT 'completed'
        CHECK (status IN ('completed', 'void')),

    -- Business details snapshot
    -- These values must remain unchanged on historical invoices.
    business_name VARCHAR(120) NOT NULL,
    business_address TEXT,
    business_sales_person_name VARCHAR(150),
    business_email VARCHAR(254),
    business_bank_account_details VARCHAR(300),
    business_bank_branch VARCHAR(150),
    business_phone VARCHAR(50),

    -- Creation information
    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Void information
    voided_at TIMESTAMPTZ,

    voided_by UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    void_reason TEXT,

    -- Grand total:
    -- subtotal - discount + packing charge
    CONSTRAINT chk_other_invoice_totals
        CHECK (
            grand_total =
                subtotal - discount_amount + packing_charge
        ),

    -- Discount amount must match the percentage.
    CONSTRAINT chk_other_invoice_discount
        CHECK (
            discount_amount =
                ROUND(subtotal * discount_percent / 100, 2)
        ),

    -- Completed and void invoices must have consistent void fields.
    CONSTRAINT chk_other_invoice_void_state
        CHECK (
            (
                status = 'completed'
                AND voided_at IS NULL
                AND voided_by IS NULL
                AND void_reason IS NULL
            )
            OR
            (
                status = 'void'
                AND voided_at IS NOT NULL
                AND voided_by IS NOT NULL
                AND NULLIF(BTRIM(void_reason), '') IS NOT NULL
            )
        )
);


-- ============================================================
-- 4. OTHERS INVOICE ITEMS
-- ============================================================

CREATE TABLE public.other_invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_id UUID NOT NULL
        REFERENCES public.other_invoices(id)
        ON DELETE RESTRICT,

    item_id UUID NOT NULL
        REFERENCES public.items(id)
        ON DELETE RESTRICT,

    -- Item snapshots
    sku_snapshot VARCHAR(60) NOT NULL,
    name_en_snapshot VARCHAR(200) NOT NULL,
    name_si_snapshot VARCHAR(200) NOT NULL,

    -- Quantity and price snapshots
    quantity INTEGER NOT NULL
        CHECK (quantity > 0),

    unit_cost_snapshot NUMERIC(12, 2) NOT NULL
        CHECK (unit_cost_snapshot >= 0),

    unit_selling_price NUMERIC(12, 2) NOT NULL
        CHECK (unit_selling_price >= 0),

    line_total NUMERIC(12, 2) NOT NULL
        CHECK (line_total >= 0),

    CONSTRAINT uq_other_invoice_item
        UNIQUE (invoice_id, item_id),

    CONSTRAINT chk_other_invoice_item_total
        CHECK (
            line_total =
                ROUND(unit_selling_price * quantity, 2)
        )
);


-- ============================================================
-- 5. INDEXES
-- ============================================================

CREATE INDEX idx_other_invoices_date
    ON public.other_invoices (
        invoice_date DESC,
        created_at DESC
    );

CREATE INDEX idx_other_invoices_status_date
    ON public.other_invoices (
        status,
        invoice_date DESC
    );

CREATE INDEX idx_other_invoices_customer_name
    ON public.other_invoices (customer_name);

CREATE INDEX idx_other_invoice_items_item
    ON public.other_invoice_items (item_id);


-- ============================================================
-- 6. DEFAULT OTHERS INVOICE SETTINGS
-- ============================================================

INSERT INTO public.app_settings (key, value)
VALUES (
    'other_invoice_settings',
    jsonb_build_object(
        'prefix', 'KE',
        'salesPersonName', NULL,
        'businessEmail', NULL,
        'bankAccountDetails', NULL,
        'bankBranch', NULL,
        'businessPhone', NULL
    )
)
ON CONFLICT (key) DO NOTHING;


-- ============================================================
-- 7. COMPLETE MIGRATION
-- ============================================================

COMMIT;

