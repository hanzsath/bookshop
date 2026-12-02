-- Synthetic-only schema for an owner-approved disposable database.
-- Run only after verifying current_database() is bookshop_maintenance_test.
CREATE TABLE public.app_settings (
  key varchar(100) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL,
  action varchar(100) NOT NULL CHECK (action <> 'PGTEST_FAIL_AUDIT'),
  entity_type varchar(80) NOT NULL,
  entity_id uuid NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.maintenance_pgtest_identity (
  resource_id text PRIMARY KEY,
  run_id text NOT NULL,
  database_name text NOT NULL,
  image_id text NOT NULL
);

INSERT INTO public.maintenance_pgtest_identity(resource_id, run_id, database_name, image_id)
VALUES (
  'bookshop-maintenance-pgtest',
  :'pgtest_run_id',
  'bookshop_maintenance_test',
  :'pgtest_image_id'
);

GRANT USAGE ON SCHEMA public TO bookshop_maintenance_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings TO bookshop_maintenance_test;
GRANT SELECT, INSERT ON public.audit_logs TO bookshop_maintenance_test;
GRANT SELECT ON public.maintenance_pgtest_identity TO bookshop_maintenance_test;
