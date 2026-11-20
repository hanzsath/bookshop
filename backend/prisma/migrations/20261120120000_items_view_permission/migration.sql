BEGIN;

INSERT INTO permission_definitions (
    key,
    module,
    action,
    scope,
    is_protected,
    is_active
)
VALUES (
    'items:view',
    'items',
    'view',
    'global',
    FALSE,
    TRUE
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permission_defaults (role_id, permission_id, effect, created_at, updated_at)
SELECT r.id, pd.id, 'allow', NOW(), NOW()
FROM roles r
CROSS JOIN permission_definitions pd
WHERE r.name IN ('superadmin', 'admin', 'user', 'viewer')
  AND pd.key = 'items:view'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
