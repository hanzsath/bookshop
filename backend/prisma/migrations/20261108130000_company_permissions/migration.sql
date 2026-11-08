BEGIN;

CREATE TABLE user_companies (
    user_id UUID NOT NULL,
    company_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_companies_pkey
        PRIMARY KEY (user_id, company_id),

    CONSTRAINT user_companies_user_fkey
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT user_companies_company_fkey
        FOREIGN KEY (company_id)
        REFERENCES companies(id)
        ON DELETE CASCADE
);

CREATE INDEX user_companies_company_id_idx
    ON user_companies(company_id);


CREATE TABLE user_company_permissions (
    user_id UUID NOT NULL,
    company_id UUID NOT NULL,
    permission VARCHAR(80) NOT NULL,
    effect VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_company_permissions_pkey
        PRIMARY KEY (user_id, company_id, permission),

    CONSTRAINT user_company_permissions_membership_fkey
        FOREIGN KEY (user_id, company_id)
        REFERENCES user_companies(user_id, company_id)
        ON DELETE CASCADE,

    CONSTRAINT user_company_permissions_effect_check
        CHECK (effect IN ('grant', 'deny')),

    CONSTRAINT user_company_permissions_permission_check
        CHECK (length(trim(permission)) > 0)
);

-- Preserve existing access during the initial rollout.
-- Every currently active user receives membership in every active company.
INSERT INTO user_companies (user_id, company_id)
SELECT u.id, c.id
FROM users u
CROSS JOIN companies c
WHERE u.is_active = TRUE
  AND c.is_active = TRUE;

COMMIT;
