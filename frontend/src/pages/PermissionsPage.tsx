import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { IconBuilding, IconCheck, IconLock, IconUsers } from '../components/icons';
import { useAuth } from '../lib/auth';
import './PermissionsPage.css';

type RoleName = 'superadmin' | 'admin' | 'user' | 'viewer';
type PermissionKey =
  | 'students:view'
  | 'students:edit'
  | 'sales:create'
  | 'sales:edit'
  | 'sales:void';
type Effect = 'inherit' | 'grant' | 'deny';
type GlobalEffect = 'allow' | 'deny';
type Section = 'global' | 'company';

interface PermissionDefinition {
  id: string;
  key: string;
  module: string;
  action: string;
  scope: string;
  isProtected: boolean;
  isActive: boolean;
  effect?: GlobalEffect | null;
  updatedAt?: string | null;
}

interface GlobalUser {
  id: string;
  username: string;
  displayName: string;
  role: { name: RoleName };
}

interface RoleDefaultsResponse {
  role: RoleName;
  permissions: PermissionDefinition[];
}

interface UserAssignment {
  effect: GlobalEffect;
  updatedAt: string;
  permission: PermissionDefinition;
}

interface EffectivePermission extends PermissionDefinition {
  allowed: boolean;
  reason: string;
}

interface EffectivePermissionsResponse {
  user: { id: string; username: string; role: RoleName };
  companyId: string | null;
  permissions: EffectivePermission[];
}

type GlobalLoadState = 'loading' | 'ready' | 'disabled' | 'error';

const ROLE_OPTIONS: RoleName[] = ['superadmin', 'admin', 'user', 'viewer'];
let globalPermissionManagementDisabled = false;

function permissionGroups(permissions: PermissionDefinition[]) {
  return permissions.reduce<Record<string, PermissionDefinition[]>>((groups, permission) => {
    (groups[permission.module] ??= []).push(permission);
    return groups;
  }, {});
}

function errorDetails(error: unknown) {
  if (typeof error !== 'object' || error === null) return {};
  const value = error as { status?: number; body?: { code?: string }; message?: string };
  return {
    status: value.status,
    code: value.body?.code,
    message: value.message,
  };
}

function isPermissionManagementDisabled(error: unknown) {
  const details = errorDetails(error);
  return details.status === 503 && details.code === 'PERMISSION_MANAGEMENT_DISABLED';
}

function permissionLabel(permission: PermissionDefinition) {
  const label = permission.action.replace(/[-_]/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatReason(reason: string) {
  return reason.replace(/[-_]/g, ' ');
}

export default function PermissionsPage() {
  const { user } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';
  const [section, setSection] = useState<Section>('global');

  return (
    <div className="permissions-page space-y-5">
      <PageHeader
        title={section === 'company' ? 'Company access' : 'Permission manager'}
        subtitle={section === 'company'
          ? 'Choose a user, then manage that user’s access and permissions for each company.'
          : 'Set role defaults or make a specific user exception.'}
      />

      <div className="permission-tabs" role="tablist" aria-label="Permission manager sections">
        <button
          type="button"
          role="tab"
          id="global-permissions-tab"
          aria-selected={section === 'global'}
          aria-controls="global-permissions-panel"
          className={`permission-tab ${section === 'global' ? 'is-active' : ''}`}
          onClick={() => setSection('global')}
        >
          <IconLock size={16} /> Global Permissions
        </button>
        {isSuperadmin && (
          <button
            type="button"
            role="tab"
            id="company-access-tab"
            aria-selected={section === 'company'}
            aria-controls="company-access-panel"
            className={`permission-tab ${section === 'company' ? 'is-active' : ''}`}
            onClick={() => setSection('company')}
          >
            <IconBuilding size={16} /> Company Access
          </button>
        )}
      </div>

      <div
        id="global-permissions-panel"
        role="tabpanel"
        aria-labelledby="global-permissions-tab"
        hidden={section !== 'global'}
      >
        <GlobalPermissionsSection />
      </div>
      {section === 'company' && isSuperadmin ? (
        <div id="company-access-panel" role="tabpanel" aria-labelledby="company-access-tab">
          <CompanyAccessSection />
        </div>
      ) : null}
    </div>
  );
}

function GlobalPermissionsSection() {
  const toast = useToast();
  const { user } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';
  const disabledRef = useRef(globalPermissionManagementDisabled);
  const [loadState, setLoadState] = useState<GlobalLoadState>('loading');
  const [definitions, setDefinitions] = useState<PermissionDefinition[]>([]);
  const [users, setUsers] = useState<GlobalUser[]>([]);
  const [selectedRole, setSelectedRole] = useState<RoleName>('admin');
  const [roleDefaults, setRoleDefaults] = useState<PermissionDefinition[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [assignments, setAssignments] = useState<UserAssignment[]>([]);
  const [effective, setEffective] = useState<EffectivePermissionsResponse | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [userLoading, setUserLoading] = useState(false);
  const [roleDefaultsLoaded, setRoleDefaultsLoaded] = useState(false);
  const [userDataLoaded, setUserDataLoaded] = useState(false);
  const [dataError, setDataError] = useState('');
  const [roleError, setRoleError] = useState('');
  const [userError, setUserError] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const [view, setView] = useState<'role' | 'user'>('user');
  const [permissionSearch, setPermissionSearch] = useState('');

  useEffect(() => {
    let active = true;

    async function loadGlobalCatalog() {
      if (disabledRef.current) {
        setLoadState('disabled');
        return;
      }

      try {
        const permissionDefinitions = await api.get<PermissionDefinition[]>('/permissions/definitions');
        if (!active) return;
        setDefinitions(permissionDefinitions);

        const manageableUsers = await api.get<GlobalUser[]>('/permissions/manageable-users');
        if (!active) return;
        setUsers(manageableUsers);
        setSelectedUserId(manageableUsers[0]?.id ?? '');
        setLoadState('ready');
      } catch (error) {
        if (!active) return;
        if (isPermissionManagementDisabled(error)) {
          disabledRef.current = true;
          globalPermissionManagementDisabled = true;
          setLoadState('disabled');
        } else {
          setLoadState('error');
          setDataError(errorDetails(error).message || 'Unable to load global permissions.');
        }
      }
    }

    void loadGlobalCatalog();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loadState !== 'ready' || disabledRef.current) return;
    let active = true;
    setRoleLoading(true);
    setRoleDefaultsLoaded(false);
    setRoleError('');
    setRoleDefaults([]);

    api.get<RoleDefaultsResponse>(`/permissions/roles/${selectedRole}/defaults`)
      .then((result) => {
        if (active) {
          setRoleDefaults(result.permissions);
          setRoleDefaultsLoaded(true);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isPermissionManagementDisabled(error)) {
          disabledRef.current = true;
          globalPermissionManagementDisabled = true;
          setLoadState('disabled');
        } else {
          setRoleError(errorDetails(error).message || 'Unable to load role defaults.');
        }
      })
      .finally(() => { if (active) setRoleLoading(false); });

    return () => { active = false; };
  }, [loadState, selectedRole]);

  useEffect(() => {
    if (loadState !== 'ready' || !selectedUserId || disabledRef.current) {
      setAssignments([]);
      setEffective(null);
      setUserDataLoaded(false);
      return;
    }

    let active = true;
    setUserLoading(true);
    setAssignments([]);
    setEffective(null);
    setUserDataLoaded(false);
    setUserError('');

    Promise.all([
      api.get<UserAssignment[]>(`/permissions/users/${selectedUserId}/assignments`),
      api.get<EffectivePermissionsResponse>(`/permissions/users/${selectedUserId}/effective`),
    ])
      .then(([userAssignments, effectivePermissions]) => {
        if (!active) return;
        setAssignments(userAssignments);
        setEffective(effectivePermissions);
        setUserDataLoaded(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isPermissionManagementDisabled(error)) {
          disabledRef.current = true;
          globalPermissionManagementDisabled = true;
          setLoadState('disabled');
        } else {
          setUserError(errorDetails(error).message || 'Unable to load this user’s permissions.');
        }
      })
      .finally(() => { if (active) setUserLoading(false); });

    return () => { active = false; };
  }, [loadState, selectedUserId]);

  async function saveRoleDefault(permission: PermissionDefinition, effect: string) {
    if (!isSuperadmin || permission.isProtected || savingKey) return;
    const key = `role:${permission.key}`;
    setSavingKey(key);
    try {
      const path = `/permissions/roles/${selectedRole}/defaults/${encodeURIComponent(permission.key)}`;
      if (effect === 'inherit') await api.del(path);
      else await api.put(path, { effect });
      const [refreshed, refreshedEffective] = await Promise.all([
        api.get<RoleDefaultsResponse>(`/permissions/roles/${selectedRole}/defaults`),
        selectedUserId
          ? api.get<EffectivePermissionsResponse>(`/permissions/users/${selectedUserId}/effective`)
          : Promise.resolve(null),
      ]);
      setRoleDefaults(refreshed.permissions);
      if (refreshedEffective) setEffective(refreshedEffective);
      toast.success('Role default saved.');
    } catch (error) {
      if (isPermissionManagementDisabled(error)) {
        disabledRef.current = true;
        globalPermissionManagementDisabled = true;
        setLoadState('disabled');
      } else {
        toast.error(errorDetails(error).message || 'Failed to save role default.');
      }
    } finally {
      setSavingKey('');
    }
  }

  async function saveUserAssignment(permission: PermissionDefinition, effect: string) {
    if (!selectedUserId || permission.isProtected || savingKey) return;
    const key = `user:${permission.key}`;
    setSavingKey(key);
    try {
      const path = `/permissions/users/${selectedUserId}/assignments/${encodeURIComponent(permission.key)}`;
      if (effect === 'inherit') await api.del(path);
      else await api.put(path, { effect });
      const [updatedAssignments, updatedEffective] = await Promise.all([
        api.get<UserAssignment[]>(`/permissions/users/${selectedUserId}/assignments`),
        api.get<EffectivePermissionsResponse>(`/permissions/users/${selectedUserId}/effective`),
      ]);
      setAssignments(updatedAssignments);
      setEffective(updatedEffective);
      toast.success('User assignment saved.');
    } catch (error) {
      if (isPermissionManagementDisabled(error)) {
        disabledRef.current = true;
        globalPermissionManagementDisabled = true;
        setLoadState('disabled');
      } else {
        toast.error(errorDetails(error).message || 'Failed to save user assignment.');
      }
    } finally {
      setSavingKey('');
    }
  }

  const filteredDefinitions = useMemo(() => {
    const query = permissionSearch.trim().toLowerCase();
    if (!query) return definitions;
    return definitions.filter((permission) => [
      permission.module,
      permission.action,
      permission.key,
      permission.scope,
    ].some((value) => value.toLowerCase().includes(query)));
  }, [definitions, permissionSearch]);
  const groupedDefinitions = useMemo(() => permissionGroups(filteredDefinitions), [filteredDefinitions]);
  const roleEffectByKey = new Map(roleDefaults.map((permission) => [permission.key, permission.effect ?? 'inherit']));
  const assignmentByKey = new Map(assignments.map((assignment) => [assignment.permission.key, assignment.effect]));
  const effectiveByKey = new Map(effective?.permissions.map((permission) => [permission.key, permission]) ?? []);
  const selectedManagedUser = users.find((managedUser) => managedUser.id === selectedUserId);

  if (loadState === 'loading') {
    return <div className="permission-message" role="status">Loading global permission definitions…</div>;
  }

  if (loadState === 'disabled') {
    return (
      <div className="permission-notice permission-notice-disabled" role="status">
        <IconLock size={19} />
        <div>
          <h2>Global permission management unavailable</h2>
          <p>Global permission management is currently unavailable. Company Access remains available to Superadmins.</p>
        </div>
      </div>
    );
  }

  if (loadState === 'error') {
    return <div className="permission-message permission-message-error" role="alert">{dataError || 'Unable to load global permissions.'}</div>;
  }

  return (
    <section className="global-permissions">
      <div className="permission-workspace">
        <div className="permission-workspace-top">
          <div className="permission-view-switch" role="group" aria-label="Permission type">
            <button type="button" className={view === 'user' ? 'is-active' : ''} aria-pressed={view === 'user'} onClick={() => setView('user')}>
              Individual user
            </button>
            <button type="button" className={view === 'role' ? 'is-active' : ''} aria-pressed={view === 'role'} onClick={() => setView('role')}>
              Role defaults
            </button>
          </div>

          <label className="permission-target-select">
            <span>{view === 'role' ? 'Select role' : 'Select user'}</span>
            {view === 'role' ? (
              <select className="form-input" value={selectedRole} disabled={Boolean(savingKey)} onChange={(event) => setSelectedRole(event.target.value as RoleName)}>
                {ROLE_OPTIONS.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
              </select>
            ) : (
              <select className="form-input" value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)} disabled={users.length === 0 || Boolean(savingKey)}>
                {users.length === 0 ? <option value="">No manageable users</option> : users.map((managedUser) => (
                  <option key={managedUser.id} value={managedUser.id}>
                    {managedUser.displayName} (@{managedUser.username}) · {ROLE_LABELS[managedUser.role.name]}
                  </option>
                ))}
              </select>
            )}
          </label>
        </div>

        <div className="permission-list-toolbar">
          <div>
            <h2>{view === 'role' ? `${ROLE_LABELS[selectedRole]} role defaults` : `Permissions for ${selectedManagedUser?.displayName ?? effective?.user.username ?? 'selected user'}`}</h2>
            <p>{view === 'role'
              ? isSuperadmin ? 'Changes apply to users with this role unless a user override exists.' : 'Role defaults are read-only for your account.'
              : 'Individual choices override role defaults. Inherit keeps the role setting.'}</p>
          </div>
          <label className="permission-search">
            <span className="sr-only">Search permissions</span>
            <input
              type="search"
              className="form-input"
              value={permissionSearch}
              onChange={(event) => setPermissionSearch(event.target.value)}
              placeholder="Search permissions"
            />
          </label>
        </div>
      </div>

      {dataError && <p className="permission-message-error" role="alert">{dataError}</p>}

      <section className="permission-panel permission-single-panel">
        {view === 'role' && roleError && <p className="permission-message-error" role="alert">{roleError}</p>}
        {view === 'user' && userError && <p className="permission-message-error" role="alert">{userError}</p>}
        {view === 'role' && roleLoading ? (
          <p className="permission-message" role="status">Loading role defaults…</p>
        ) : view === 'user' && users.length === 0 ? (
          <p className="permission-empty">No users are currently manageable for your account.</p>
        ) : view === 'user' && userLoading && !effective ? (
          <p className="permission-message" role="status">Loading user assignments…</p>
        ) : view === 'user' && !userDataLoaded ? (
          <p className="permission-empty">User permission data is unavailable until it can be loaded.</p>
        ) : filteredDefinitions.length === 0 ? (
          <p className="permission-empty">{permissionSearch.trim()
            ? `No permissions match “${permissionSearch}”.`
            : 'No permission definitions are available.'}</p>
        ) : (
          <PermissionGroups groups={groupedDefinitions}>
            {(permission) => {
              const isRoleView = view === 'role';
              const effect = isRoleView
                ? roleEffectByKey.get(permission.key) ?? 'inherit'
                : assignmentByKey.get(permission.key) ?? 'inherit';
              const result = effectiveByKey.get(permission.key);
              return (
                <PermissionRow
                  key={permission.key}
                  permission={permission}
                  effect={effect}
                  disabled={(isRoleView
                    ? !isSuperadmin || !roleDefaultsLoaded || roleLoading
                    : !userDataLoaded || !selectedUserId)
                    || permission.isProtected || !permission.isActive || Boolean(savingKey)}
                  saving={savingKey === `${isRoleView ? 'role' : 'user'}:${permission.key}`}
                  onChange={(value) => {
                    if (isRoleView) void saveRoleDefault(permission, value);
                    else void saveUserAssignment(permission, value);
                  }}
                  kind={isRoleView ? 'role' : 'user'}
                  outcome={!isRoleView ? result : undefined}
                />
              );
            }}
          </PermissionGroups>
        )}
      </section>
    </section>
  );
}

function PermissionGroups({
  groups,
  children,
}: {
  groups: Record<string, PermissionDefinition[]>;
  children: (permission: PermissionDefinition) => React.ReactNode;
}) {
  const modules = Object.keys(groups);
  if (modules.length === 0) return <p className="permission-empty">No permission definitions were returned.</p>;
  return (
    <div className="permission-module-list">
      {modules.map((module) => (
        <div className="permission-module" key={module}>
          <h3>{module}</h3>
          {groups[module].map(children)}
        </div>
      ))}
    </div>
  );
}

function PermissionRow({
  permission,
  effect,
  disabled,
  saving,
  onChange,
  kind,
  outcome,
}: {
  permission: PermissionDefinition;
  effect: string;
  disabled: boolean;
  saving: boolean;
  onChange: (effect: string) => void;
  kind: 'role' | 'user';
  outcome?: EffectivePermission;
}) {
  return (
    <article className="permission-row">
      <div className="permission-row-main">
        <div className="permission-row-title">
          <strong>{permissionLabel(permission)}</strong>
          <code>{permission.key}</code>
          {permission.isProtected && <span className="permission-protected"><IconLock size={12} /> Protected</span>}
          {!permission.isActive && <span className="permission-inactive">Inactive</span>}
        </div>
        <p>{permission.scope} scope</p>
        {kind === 'user' && outcome && (
          <p className={`permission-outcome ${outcome.allowed ? 'is-allowed' : 'is-denied'}`}>
            <strong>{outcome.allowed ? 'Allowed' : 'Denied'}</strong>
            <span>Reason: {formatReason(outcome.reason)}</span>
          </p>
        )}
      </div>
      <label className="permission-effect-control">
        <span className="sr-only">{kind === 'role' ? 'Role default' : 'User assignment'} for {permission.key}</span>
        <select className="form-input" value={effect} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          {kind === 'user' && <option value="inherit">Inherit</option>}
          {kind === 'role' && <option value="inherit">No override</option>}
          <option value="allow">Allow</option>
          <option value="deny">Deny</option>
        </select>
        {saving && <span className="permission-saving">Saving…</span>}
      </label>
    </article>
  );
}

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
    key: 'sales:edit',
    label: 'Edit sales',
    description: 'Edit sale items and student details for this company',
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
    'sales:edit': true,
    'sales:void': true,
  },
  admin: {
    'students:view': true,
    'students:edit': true,
    'sales:create': true,
    'sales:edit': true,
    'sales:void': true,
  },
  user: {
    'students:view': true,
    'students:edit': true,
    'sales:create': true,
    'sales:edit': true,
    'sales:void': false,
  },
  viewer: {
    'students:view': true,
    'students:edit': false,
    'sales:create': false,
    'sales:edit': false,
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

function CompanyAccessSection() {
  const toast = useToast();

  const [directory, setDirectory] = useState<Directory | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [draft, setDraft] = useState<CompanyPermission[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingCompanyId, setSavingCompanyId] = useState<string | null>(null);
  const [companySearch, setCompanySearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState<'all' | 'enabled' | 'disabled'>('all');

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
  const visibleCompanies = useMemo(() => {
    const query = companySearch.trim().toLowerCase();
    return draft.filter((company) => {
      const matchesQuery = !query || `${company.name} ${company.code}`.toLowerCase().includes(query);
      const matchesFilter = companyFilter === 'all'
        || (companyFilter === 'enabled' ? company.access : !company.access);
      return matchesQuery && matchesFilter;
    });
  }, [companyFilter, companySearch, draft]);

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
              'sales:edit': 'inherit',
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
          <>
          <div className="permission-company-filters">
            <label>
              <span>Search companies</span>
              <input
                type="search"
                className="form-input"
                value={companySearch}
                onChange={(event) => setCompanySearch(event.target.value)}
                placeholder="Name or company code"
              />
            </label>
            <label>
              <span>Access status</span>
              <select className="form-input" value={companyFilter} onChange={(event) => setCompanyFilter(event.target.value as typeof companyFilter)}>
                <option value="all">All companies</option>
                <option value="enabled">Access enabled</option>
                <option value="disabled">Access disabled</option>
              </select>
            </label>
            <p>{visibleCompanies.length} of {draft.length} companies</p>
          </div>
          {visibleCompanies.length === 0 ? (
            <p className="permission-empty">No companies match these filters.</p>
          ) : (
          <div className="space-y-3 p-3 sm:p-4">
            {visibleCompanies.map((company) => {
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
          </>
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
