-- ============================================================================
-- Bookshop Management prerequisite schema v1.
-- State immediately before Prisma migration 20261108130000_company_permissions.
-- PostgreSQL 16 target. Apply only to a verified empty database in one transaction
-- together with record-prerequisite-attestation.sql. This file is source only.
-- SHA-256 is recorded in manifest.json after this file is finalized.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- The future bootstrap executor must classify the target as empty first and
-- apply this file plus the parameterized attestation statement atomically.
-- No API startup path executes this schema.

-- ============================================================================
-- CORE: COMPANIES, STUDENTS, ITEMS, INVENTORY
-- ============================================================================

CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    notes TEXT,
    packing_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    packing_charge NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT companies_packing_charge_nonnegative CHECK (packing_charge >= 0)
);

CREATE TABLE students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id),
    student_number VARCHAR(50) NOT NULL,
    full_name VARCHAR(200) NOT NULL,
    phone VARCHAR(30),
    email VARCHAR(254),
    address TEXT,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_student_number_per_company UNIQUE (company_id, student_number),
    CONSTRAINT uq_student_company_pair UNIQUE (company_id, id)
);

CREATE INDEX idx_students_name ON students (full_name);
CREATE INDEX idx_students_company ON students (company_id);

CREATE TABLE items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku VARCHAR(60) NOT NULL UNIQUE,
    name_en VARCHAR(200) NOT NULL,
    name_si VARCHAR(200) NOT NULL,
    description TEXT,
    cost_price NUMERIC(12,2) NOT NULL CHECK (cost_price >= 0),
    market_price NUMERIC(12,2) CHECK (market_price IS NULL OR market_price >= 0),
    selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    student_billing_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE inventory (
    item_id UUID PRIMARY KEY REFERENCES items(id),
    quantity INTEGER NOT NULL DEFAULT 0,
    low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES items(id),
    quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
    reason VARCHAR(30) NOT NULL CHECK (
        reason IN ('opening_stock', 'purchase', 'return', 'sale', 'void_reversal', 'adjustment')
    ),
    reference_id UUID,
    note TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_movements_item_date ON stock_movements (item_id, created_at DESC);

-- ============================================================================
-- USERS, ROLES, SESSIONS
-- ============================================================================

CREATE TABLE roles (
    id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(30) NOT NULL UNIQUE CHECK (
        name IN ('superadmin', 'admin', 'user', 'viewer')
    )
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id SMALLINT NOT NULL REFERENCES roles(id),
    username VARCHAR(80) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name VARCHAR(150) NOT NULL,
    email VARCHAR(254),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_expiry ON sessions (expires_at);

-- ============================================================================
-- SALES, SALE ITEMS, PAYMENTS
-- ============================================================================

CREATE TABLE sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_number VARCHAR(40) NOT NULL UNIQUE,
    company_id UUID NOT NULL,
    student_id UUID NOT NULL,
    created_by UUID NOT NULL REFERENCES users(id),

    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'completed', 'void')),

    subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
    packing_charge NUMERIC(12,2) NOT NULL CHECK (packing_charge >= 0),
    grand_total NUMERIC(12,2) NOT NULL CHECK (grand_total >= 0),

    notes TEXT,
    completed_at TIMESTAMPTZ,
    voided_at TIMESTAMPTZ,
    voided_by UUID REFERENCES users(id),
    void_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_sale_student_company
        FOREIGN KEY (company_id, student_id) REFERENCES students (company_id, id)
);

CREATE INDEX idx_sales_company_date ON sales (company_id, created_at DESC);
CREATE INDEX idx_sales_student_date ON sales (student_id, created_at DESC);
CREATE INDEX idx_sales_status ON sales (status);

CREATE TABLE sale_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES items(id),

    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),
    unit_market_price NUMERIC(12,2) CHECK (unit_market_price IS NULL OR unit_market_price >= 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),

    CONSTRAINT uq_item_per_sale UNIQUE (sale_id, item_id)
);

-- Payments table kept in schema but unused in v1 UI
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID NOT NULL REFERENCES sales(id),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    method VARCHAR(30) NOT NULL CHECK (method IN ('cash', 'bank_transfer', 'card', 'other')),
    reference_number VARCHAR(100),
    received_by UUID NOT NULL REFERENCES users(id),
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- STOCK ALERTS (persistent, read/unread)
-- ============================================================================

CREATE TABLE stock_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES items(id),
    quantity_at_alert INTEGER NOT NULL,
    threshold_at_alert INTEGER NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_unresolved_alert_per_item
        UNIQUE (item_id) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX idx_stock_alerts_unread ON stock_alerts (is_read) WHERE resolved_at IS NULL;

-- ============================================================================
-- EMPLOYEES, SALARIES, EXPENSES
-- ============================================================================

CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_number VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(200) NOT NULL,
    phone VARCHAR(30),
    email VARCHAR(254),
    address TEXT,
    job_title VARCHAR(100),
    date_joined DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Global employee attendance tracking.
-- No record means attendance has not been recorded.

CREATE TABLE employee_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    attendance_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL
        CHECK (status IN ('FULL_DAY', 'HALF_DAY', 'ABSENT')),
    marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_employee_attendance_employee_date
        UNIQUE (employee_id, attendance_date)
);

CREATE INDEX idx_employee_attendance_date
    ON employee_attendance(attendance_date);

-- Salary: full days × full-day rate + half days × half-day rate + bonus
CREATE TABLE salary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    salary_period DATE NOT NULL,

    full_days SMALLINT NOT NULL DEFAULT 0
        CHECK (full_days BETWEEN 0 AND 31),
    half_days SMALLINT NOT NULL DEFAULT 0
        CHECK (half_days BETWEEN 0 AND 31),

    full_day_rate NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (full_day_rate >= 0),
    half_day_rate NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (half_day_rate >= 0),
    bonus NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (bonus >= 0),

    amount NUMERIC(12,2) GENERATED ALWAYS AS (
        (full_days * full_day_rate)
        + (half_days * half_day_rate)
        + bonus
    ) STORED,

    status VARCHAR(20) NOT NULL DEFAULT 'unpaid'
        CHECK (status IN ('unpaid', 'paid', 'cancelled')),
    paid_at TIMESTAMPTZ,
    entered_by UUID NOT NULL REFERENCES users(id),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_employee_salary_period UNIQUE (employee_id, salary_period),
    CONSTRAINT chk_salary_period_start CHECK (EXTRACT(DAY FROM salary_period) = 1),
    CONSTRAINT chk_salary_attendance_days CHECK (full_days + half_days <= 31),
    CONSTRAINT chk_salary_paid_date CHECK (
        (status = 'paid' AND paid_at IS NOT NULL)
        OR (status <> 'paid' AND paid_at IS NULL)
    )
);

CREATE TABLE expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(100) NOT NULL,
    description TEXT,
    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    expense_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'cancelled')),
    entered_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- OTHERS BILLING
-- ============================================================================

-- Invoice number sequence, separated by configurable prefix.
CREATE TABLE other_invoice_counters (
    prefix VARCHAR(10) PRIMARY KEY
        CHECK (prefix ~ '^[A-Z0-9]{1,10}$'),
    last_number BIGINT NOT NULL DEFAULT 0
        CHECK (last_number >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Independent invoices for non-student customers.
CREATE TABLE other_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_number VARCHAR(40) NOT NULL UNIQUE
        CHECK (invoice_number ~ '^INV-[A-Z0-9]{1,10}-[0-9]{4,}$'),

    customer_name VARCHAR(200),
    outlet_address TEXT,
    customer_phone VARCHAR(30),

    invoice_date DATE NOT NULL,

    subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),

    discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0
        CHECK (discount_percent BETWEEN 0 AND 100),

    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (
            discount_amount >= 0
            AND discount_amount <= subtotal
        ),

    packing_charge NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (packing_charge >= 0),

    grand_total NUMERIC(12,2) NOT NULL CHECK (grand_total >= 0),

    status VARCHAR(20) NOT NULL DEFAULT 'completed'
        CHECK (status IN ('completed', 'void')),

    -- Historical business details snapshot.
    business_name VARCHAR(120) NOT NULL,
    business_address TEXT,
    business_sales_person_name VARCHAR(150),
    business_email VARCHAR(254),
    business_bank_account_details VARCHAR(300),
    business_phone VARCHAR(50),

    created_by UUID NOT NULL
        REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    voided_at TIMESTAMPTZ,
    voided_by UUID REFERENCES users(id) ON DELETE RESTRICT,
    void_reason TEXT,

    CONSTRAINT chk_other_invoice_totals
        CHECK (
            grand_total = subtotal - discount_amount + packing_charge
        ),

    CONSTRAINT chk_other_invoice_discount
        CHECK (
            discount_amount =
                ROUND(subtotal * discount_percent / 100, 2)
        ),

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

-- Immutable item details captured when an invoice is created.
CREATE TABLE other_invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_id UUID NOT NULL
        REFERENCES other_invoices(id) ON DELETE RESTRICT,

    item_id UUID NOT NULL
        REFERENCES items(id) ON DELETE RESTRICT,

    sku_snapshot VARCHAR(60) NOT NULL,
    name_en_snapshot VARCHAR(200) NOT NULL,
    name_si_snapshot VARCHAR(200) NOT NULL,

    quantity INTEGER NOT NULL CHECK (quantity > 0),

    unit_cost_snapshot NUMERIC(12,2) NOT NULL
        CHECK (unit_cost_snapshot >= 0),

    unit_selling_price NUMERIC(12,2) NOT NULL
        CHECK (unit_selling_price >= 0),

    line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),

    CONSTRAINT uq_other_invoice_item
        UNIQUE (invoice_id, item_id),

    CONSTRAINT chk_other_invoice_item_total
        CHECK (
            line_total =
                ROUND(unit_selling_price * quantity, 2)
        )
);

CREATE INDEX idx_other_invoices_date
    ON other_invoices (invoice_date DESC, created_at DESC);

CREATE INDEX idx_other_invoices_status_date
    ON other_invoices (status, invoice_date DESC);

CREATE INDEX idx_other_invoices_customer_name
    ON other_invoices (customer_name);

CREATE INDEX idx_other_invoice_items_item
    ON other_invoice_items (item_id);

CREATE TABLE public.installation_attestations (
    baseline_key VARCHAR(32) PRIMARY KEY,
    origin VARCHAR(12) NOT NULL,
    baseline_id VARCHAR(80),
    baseline_version INTEGER,
    baseline_sha256 VARCHAR(64),
    schema_fingerprint VARCHAR(64),
    verification_status VARCHAR(12) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_at TIMESTAMPTZ,
    CONSTRAINT installation_attestations_key_check
        CHECK (baseline_key = 'bookshop'),
    CONSTRAINT installation_attestations_origin_check
        CHECK (origin IN ('fresh', 'legacy')),
    CONSTRAINT installation_attestations_status_check
        CHECK (verification_status IN ('pending', 'verified')),
    CONSTRAINT installation_attestations_origin_fields_check
        CHECK (
            (origin = 'fresh'
                AND baseline_id IS NOT NULL
                AND baseline_version IS NOT NULL
                AND baseline_sha256 ~ '^[0-9a-f]{64}$')
            OR
            (origin = 'legacy'
                AND baseline_id IS NULL
                AND baseline_version IS NULL
                AND baseline_sha256 IS NULL)
        ),
    CONSTRAINT installation_attestations_verification_check
        CHECK (
            (verification_status = 'pending' AND verified_at IS NULL)
            OR
            (verification_status = 'verified'
                AND schema_fingerprint ~ '^[0-9a-f]{64}$'
                AND verified_at IS NOT NULL)
        )
);

-- ============================================================================
-- SETTINGS & AUDIT
-- ============================================================================

CREATE TABLE app_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL,
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(80) NOT NULL,
    entity_id UUID,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_date ON audit_logs (created_at DESC);

-- Late FK for stock_movements → users
ALTER TABLE stock_movements
    ADD CONSTRAINT fk_stock_movement_user
    FOREIGN KEY (created_by) REFERENCES users(id);

-- Required system rows for the following permission migrations only.
-- No companies, users, business settings, counters or demonstration records are seeded.
INSERT INTO roles (name)
VALUES ('superadmin'), ('admin'), ('user'), ('viewer');
