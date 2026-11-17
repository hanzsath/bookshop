ALTER TABLE other_invoices
    ADD COLUMN IF NOT EXISTS business_bank_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS business_bank_account_holder_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS business_bank_account_number VARCHAR(100),
    ADD COLUMN IF NOT EXISTS business_bank_branch VARCHAR(150);
