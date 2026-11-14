BEGIN;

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
) VALUES (
    gen_random_uuid(),
    'sales:edit',
    'sales',
    'edit',
    'company',
    FALSE,
    TRUE,
    NOW(),
    NOW()
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permission_defaults (
    role_id,
    permission_id,
    effect,
    created_at,
    updated_at
)
SELECT role.id, permission.id, 'allow', NOW(), NOW()
FROM roles AS role
CROSS JOIN permission_definitions AS permission
WHERE role.name IN ('superadmin', 'admin', 'user')
  AND permission.key = 'sales:edit'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
