BEGIN;

CREATE TABLE permission_definitions (
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    key VARCHAR(80) NOT NULL,
    module VARCHAR(80) NOT NULL,
    action VARCHAR(80) NOT NULL,
    scope VARCHAR(20) NOT NULL,
    is_protected BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT permission_definitions_pkey
        PRIMARY KEY (id),

    CONSTRAINT permission_definitions_key_unique
        UNIQUE (key),

    CONSTRAINT permission_definitions_scope_check
        CHECK (scope IN ('global', 'company')),

    CONSTRAINT permission_definitions_key_check
        CHECK (length(trim(key)) > 0),

    CONSTRAINT permission_definitions_module_check
        CHECK (length(trim(module)) > 0),

    CONSTRAINT permission_definitions_action_check
        CHECK (length(trim(action)) > 0)
);

CREATE TABLE role_permission_defaults (
    role_id SMALLINT NOT NULL,
    permission_id UUID NOT NULL,
    effect VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT role_permission_defaults_pkey
        PRIMARY KEY (role_id, permission_id),

    CONSTRAINT role_permission_defaults_role_fkey
        FOREIGN KEY (role_id)
        REFERENCES roles(id)
        ON DELETE CASCADE,

    CONSTRAINT role_permission_defaults_permission_fkey
        FOREIGN KEY (permission_id)
        REFERENCES permission_definitions(id)
        ON DELETE RESTRICT,

    CONSTRAINT role_permission_defaults_effect_check
        CHECK (effect IN ('allow', 'deny'))
);

CREATE TABLE user_permission_assignments (
    user_id UUID NOT NULL,
    permission_id UUID NOT NULL,
    effect VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_permission_assignments_pkey
        PRIMARY KEY (user_id, permission_id),

    CONSTRAINT user_permission_assignments_user_fkey
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT user_permission_assignments_permission_fkey
        FOREIGN KEY (permission_id)
        REFERENCES permission_definitions(id)
        ON DELETE RESTRICT,

    CONSTRAINT user_permission_assignments_effect_check
        CHECK (effect IN ('allow', 'deny'))
);

CREATE INDEX permission_definitions_scope_is_active_idx
    ON permission_definitions(scope, is_active);

CREATE INDEX role_permission_defaults_permission_id_idx
    ON role_permission_defaults(permission_id);

CREATE INDEX user_permission_assignments_permission_id_idx
    ON user_permission_assignments(permission_id);

INSERT INTO permission_definitions (
    id,
    key,
    module,
    action,
    scope,
    is_protected,
    is_active,
    created_at,
    updated_at
) VALUES
    ('11111111-1111-4111-8111-111111111111', 'users:manage', 'users', 'manage', 'global', TRUE, TRUE, NOW(), NOW()),
    ('22222222-2222-4222-8222-222222222222', 'audit:view', 'audit', 'view', 'global', FALSE, TRUE, NOW(), NOW()),
    ('33333333-3333-4333-8333-333333333333', 'sales:void', 'sales', 'void', 'company', FALSE, TRUE, NOW(), NOW()),
    ('44444444-4444-4444-8444-444444444444', 'stock:adjust', 'stock', 'adjust', 'global', FALSE, TRUE, NOW(), NOW()),
    ('55555555-5555-4555-8555-555555555555', 'sales:create', 'sales', 'create', 'company', FALSE, TRUE, NOW(), NOW()),
    ('66666666-6666-4666-8666-666666666666', 'items:edit', 'items', 'edit', 'global', FALSE, TRUE, NOW(), NOW()),
    ('77777777-7777-4777-8777-777777777777', 'salaries:enter', 'salaries', 'enter', 'global', FALSE, TRUE, NOW(), NOW()),
    ('88888888-8888-4888-8888-888888888888', 'reports:view', 'reports', 'view', 'global', FALSE, TRUE, NOW(), NOW()),
    ('99999999-9999-4999-8999-999999999999', 'finance:view', 'finance', 'view', 'global', FALSE, TRUE, NOW(), NOW()),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'exports:create', 'exports', 'create', 'global', FALSE, TRUE, NOW(), NOW()),
    ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'students:view', 'students', 'view', 'company', FALSE, TRUE, NOW(), NOW()),
    ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'students:edit', 'students', 'edit', 'company', FALSE, TRUE, NOW(), NOW()),
    ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'companies:edit', 'companies', 'edit', 'global', FALSE, TRUE, NOW(), NOW()),
    ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'settings:edit', 'settings', 'edit', 'global', FALSE, TRUE, NOW(), NOW()),
    ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'other-invoices:view', 'other-invoices', 'view', 'global', FALSE, TRUE, NOW(), NOW()),
    ('12121212-1212-4121-8121-121212121212', 'other-invoices:create', 'other-invoices', 'create', 'global', FALSE, TRUE, NOW(), NOW()),
    ('13131313-1313-4131-8131-131313131313', 'other-invoices:void', 'other-invoices', 'void', 'global', FALSE, TRUE, NOW(), NOW()),
    ('14141414-1414-4141-8141-141414141414', 'other-invoices:settings', 'other-invoices', 'settings', 'global', FALSE, TRUE, NOW(), NOW());

DO $$
DECLARE
    missing_roles TEXT[];
BEGIN
    SELECT array_agg(required_role.name ORDER BY required_role.name)
    INTO missing_roles
    FROM unnest(ARRAY['superadmin', 'admin', 'user', 'viewer']::TEXT[]) AS required_role(name)
    LEFT JOIN roles r ON r.name = required_role.name
    WHERE r.id IS NULL;

    IF missing_roles IS NOT NULL THEN
        RAISE EXCEPTION 'Permission foundation migration requires roles: %',
            array_to_string(missing_roles, ', ');
    END IF;
END;
$$;

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'audit:view'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'sales:void'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'stock:adjust'
WHERE r.name IN ('superadmin', 'admin', 'user');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'sales:create'
WHERE r.name IN ('superadmin', 'admin', 'user');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'items:edit'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'salaries:enter'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'reports:view'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'finance:view'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'exports:create'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'students:view'
WHERE r.name IN ('superadmin', 'admin', 'user', 'viewer');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'students:edit'
WHERE r.name IN ('superadmin', 'admin', 'user');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'companies:edit'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'settings:edit'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'other-invoices:view'
WHERE r.name IN ('superadmin', 'admin', 'user', 'viewer');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'other-invoices:create'
WHERE r.name IN ('superadmin', 'admin', 'user');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'other-invoices:void'
WHERE r.name IN ('superadmin', 'admin');

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
JOIN permission_definitions pd ON pd.key = 'other-invoices:settings'
WHERE r.name IN ('superadmin', 'admin');

COMMIT;
