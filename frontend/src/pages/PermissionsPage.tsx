import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { IconBuilding, IconCheck, IconLock, IconUsers } from '../components/icons';
import './PermissionsPage.css';

type RoleName = 'superadmin' | 'admin' | 'user' | 'viewer';
type PermissionKey =
  | 'students:view'
  | 'students:edit'
  | 'sales:create'
  | 'sales:void';
type Effect = 'inherit' | 'grant' | 'deny';

interface ManagerUser {
  id: string;
  username: string;
  displayName: string;
  isActive: boolean;
  role: { name: RoleName };
}

interface CompanyPermission {
  id: string;
  code: string;
  name: string;
  access: boolean;
  permissions: Record<PermissionKey, Effect>;
}

interface UserDetail {
  user: ManagerUser;
  companies: CompanyPermission[];
}

interface Directory {
  users: ManagerUser[];
  companies: { id: string; code: string; name: string }[];
  permissions: PermissionKey[];
}

const PERMISSION_INFO: {
  key: PermissionKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'students:view',
    label: 'View students',
    description: 'View student records in this company',
  },
  {
    key: 'students:edit',
    label: 'Manage students',
    description: 'Create and update student records',
  },
  {
    key: 'sales:create',
    label: 'Create sales',
    description: 'Create bills and sales for this company',
  },
  {
    key: 'sales:void',
    label: 'Void sales',
    description: 'Void existing sales in this company',
  },
];

const ROLE_DEFAULTS: Record<RoleName, Record<PermissionKey, boolean>> = {
  superadmin: {
    'students:view': true,
    'students:edit': true,
    'sales:create': true,
    'sales:void': true,
  },
  admin: {
    'students:view': true,
    'students:edit': true,
    'sales:create': true,
    'sales:void': true,
  },
  user: {
    'students:view': true,
    'students:edit': true,
    'sales:create': true,
    'sales:void': false,
  },
  viewer: {
    'students:view': true,
    'students:edit': false,
    'sales:create': false,
    'sales:void': false,
  },
};

const ROLE_LABELS: Record<RoleName, string> = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  user: 'User',
  viewer: 'Viewer',
};

function effectivePermission(role: RoleName, permission: PermissionKey, effect: Effect) {
  if (effect === 'grant') return true;
  if (effect === 'deny') return false;
  return ROLE_DEFAULTS[role][permission];
}

function effectLabel(effect: Effect) {
  if (effect === 'grant') return 'Allowed';
  if (effect === 'deny') return 'Denied';
  return 'Inherit';
}

export default function PermissionsPage() {
  const toast = useToast();

  const [directory, setDirectory] = useState<Directory | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [draft, setDraft] = useState<CompanyPermission[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDirectory() {
      try {
        const result = await api.get<Directory>('/permissions');
        if (!active) return;

        const editableUsers = result.users.filter(
          (user) => user.role.name !== 'superadmin'
        );

        setDirectory({ ...result, users: editableUsers });
        setSelectedUserId(editableUsers[0]?.id ?? '');
      } catch (error) {
        if (active) {
          toast.error(error instanceof Error ? error.message : 'Failed to load permission manager');
        }
      } finally {
        if (active) setLoadingDirectory(false);
      }
    }

    void loadDirectory();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedUserId) {
      setDetail(null);
      setDraft([]);
      return;
    }

    let active = true;
    setLoadingDetail(true);
    setDetail(null);
    setDraft([]);

    async function loadUserPermissions() {
      try {
        const result = await api.get<UserDetail>(`/permissions/${selectedUserId}`);
        if (!active) return;
        setDetail(result);
        setDraft(result.companies.map((company) => ({ ...company, permissions: { ...company.permissions } })));
      } catch (error) {
        if (active) {
          toast.error(error instanceof Error ? error.message : 'Failed to load company permissions');
        }
      } finally {
        if (active) setLoadingDetail(false);
      }
    }

    void loadUserPermissions();
    return () => { active = false; };
  }, [selectedUserId]);

  const selectedUser = detail?.user ?? directory?.users.find(
    (user) => user.id === selectedUserId
  );

  const accessCount = useMemo(
    () => draft.filter((company) => company.access).length,
    [draft]
  );

  function updateCompany(companyId: string, update: Partial<CompanyPermission>) {
    setDraft((current) =>
      current.map((company) =>
        company.id === companyId
          ? { ...company, ...update }
          : company
      )
    );
  }

  function updatePermission(
    companyId: string,
    permission: PermissionKey,
    effect: Effect
  ) {
    setDraft((current) =>
      current.map((company) =>
        company.id === companyId
          ? {
              ...company,
              permissions: { ...company.permissions, [permission]: effect },
            }
          : company
      )
    );
  }

  function isDirty(company: CompanyPermission) {
    const original = detail?.companies.find((item) => item.id === company.id);
    return Boolean(
      original &&
      (
        original.access !== company.access ||
        PERMISSION_INFO.some(
          ({ key }) => original.permissions[key] !== company.permissions[key]
        )
      )
    );
  }

  async function saveCompany(company: CompanyPermission) {
    if (!isDirty(company) || savingCompanyId) return;

    setSavingCompanyId(company.id);
    try {
      await api.put(
        `/permissions/${selectedUserId}/companies/${company.id}`,
        {
          access: company.access,
          permissions: company.permissions,
        }
      );

      // Removing membership also cascades the saved overrides in the database.
      // Keep local state consistent so re-enabling access starts clean.
      const savedCompany: CompanyPermission = {
        ...company,
        permissions: company.access
          ? { ...company.permissions }
          : {
              'students:view': 'inherit',
              'students:edit': 'inherit',
              'sales:create': 'inherit',
              'sales:void': 'inherit',
            },
      };

      setDetail((current) => current
        ? {
            ...current,
            companies: current.companies.map((item) =>
              item.id === company.id ? savedCompany : item
            ),
          }
        : current
      );
      setDraft((current) => current.map((item) =>
        item.id === company.id ? savedCompany : item
      ));

      toast.success(`${company.name} permissions saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save permissions');
    } finally {
      setSavingCompanyId(null);
    }
  }

  function resetCompany(companyId: string) {
    const original = detail?.companies.find((item) => item.id === companyId);
    if (!original) return;

    setDraft((current) =>
      current.map((item) =>
        item.id === companyId
          ? { ...original, permissions: { ...original.permissions } }
          : item
      )
    );
  }

  return (
    <div className="permissions-page space-y-5">
      <PageHeader
        title="Permission manager"
        subtitle="Control which companies each user can access and what they can do there."
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="permission-stat">
          <span className="permission-stat-icon"><IconUsers size={17} /></span>
          <div>
            <p className="permission-stat-label">Managed users</p>
            <p className="permission-stat-value">{directory?.users.length ?? '—'}</p>
          </div>
        </div>
        <div className="permission-stat">
          <span className="permission-stat-icon"><IconBuilding size={17} /></span>
          <div>
            <p className="permission-stat-label">Available companies</p>
            <p className="permission-stat-value">{directory?.companies.length ?? '—'}</p>
          </div>
        </div>
        <div className="permission-stat col-span-2 sm:col-span-1">
          <span className="permission-stat-icon"><IconLock size={17} /></span>
          <div>
            <p className="permission-stat-label">User company access</p>
            <p className="permission-stat-value">{loadingDetail ? '—' : accessCount}</p>
          </div>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Select user</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose an account to manage its company access.
            </p>
          </div>

          <select
            className="form-input w-full sm:max-w-sm"
            value={selectedUserId}
            onChange={(event) => setSelectedUserId(event.target.value)}
            disabled={loadingDirectory || !directory?.users.length || Boolean(savingCompanyId)}
            aria-label="Select user"
          >
            {!directory?.users.length && <option value="">No manageable users</option>}
            {directory?.users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName} (@{user.username}) — {ROLE_LABELS[user.role.name]}
                {!user.isActive ? ' — Inactive' : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedUser && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">{selectedUser.displayName}</p>
              <p className="text-xs text-slate-500">
                @{selectedUser.username} · {ROLE_LABELS[selectedUser.role.name]} role
                {!selectedUser.isActive ? ' · Account inactive' : ''}
              </p>
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
              {accessCount} of {draft.length} companies enabled
            </span>
          </div>
        )}

        {loadingDirectory || loadingDetail ? (
          <div className="space-y-3 p-4" aria-label="Loading permissions">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-24 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : !directory?.users.length ? (
          <EmptyState
            icon={<IconUsers size={30} />}
            title="No manageable users"
            description="Create a non-superadmin user first. Superadmin accounts have global access."
          />
        ) : draft.length === 0 ? (
          <EmptyState
            icon={<IconBuilding size={30} />}
            title="No active companies"
            description="Active companies will appear here when they are available."
          />
        ) : (
          <div className="space-y-3 p-3 sm:p-4">
            {draft.map((company) => {
              const dirty = isDirty(company);
              const saving = savingCompanyId === company.id;

              return (
                <article key={company.id} className="permission-company rounded-xl border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-3 py-3 sm:px-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
                        <IconBuilding size={17} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-slate-900">{company.name}</h3>
                        <p className="text-xs text-slate-500">{company.code}</p>
                      </div>
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        checked={company.access}
                        disabled={Boolean(savingCompanyId)}
                        onChange={(event) => updateCompany(company.id, { access: event.target.checked })}
                      />
                      Company access
                    </label>
                  </div>

                  {company.access ? (
                    <div className="p-3 sm:p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Company permissions
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Inherit uses the selected user's role defaults.
                        </p>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        {PERMISSION_INFO.map(({ key, label, description }) => {
                          const effect = company.permissions[key];
                          const allowed = effectivePermission(
                            selectedUser!.role.name,
                            key,
                            effect
                          );

                          return (
                            <div key={key} className="permission-control">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-800">{label}</p>
                                <p className="mt-0.5 text-[11px] text-slate-500">{description}</p>
                                <p className={`mt-1 text-[10px] font-medium ${allowed ? 'text-emerald-700' : 'text-slate-500'}`}>
                                  Effective: {allowed ? 'Allowed' : 'Denied'}
                                  {effect !== 'inherit' ? ` · ${effectLabel(effect)} override` : ' · Role default'}
                                </p>
                              </div>

                              <select
                                className="form-input permission-effect-select"
                                value={effect}
                                disabled={Boolean(savingCompanyId)}
                                onChange={(event) =>
                                  updatePermission(company.id, key, event.target.value as Effect)
                                }
                                aria-label={`${label} permission`}
                              >
                                <option value="inherit">Inherit</option>
                                <option value="grant">Allow</option>
                                <option value="deny">Deny</option>
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="px-4 py-3 text-xs text-slate-500">
                      This user cannot access this company. Permission overrides are inactive until access is enabled.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-2.5 sm:px-4">
                    <p className="text-[11px] text-slate-500">
                      {dirty ? 'Unsaved changes' : 'All changes saved'}
                    </p>
                    <div className="flex items-center gap-2">
                      {dirty && (
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => resetCompany(company.id)}
                          disabled={saving}
                        >
                          Reset
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => void saveCompany(company)}
                        disabled={!dirty || Boolean(savingCompanyId)}
                      >
                        {saving ? 'Saving…' : <><IconCheck size={14} /> Save changes</>}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-3 text-xs leading-5 text-blue-900">
        <IconLock size={16} className="mt-0.5 shrink-0" />
        <p>
          <strong>Access rule:</strong> Company membership is required first. An explicit Deny overrides the role default; Allow grants the selected company permission; Inherit follows the user's role. Superadmin accounts retain global access.
        </p>
      </div>
    </div>
  );
}
