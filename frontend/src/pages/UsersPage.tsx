
import {
  cloneElement,
  isValidElement,
  useId,
  type FormEvent,
  type ReactElement,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import './UsersPage.css';
import {
  IconPlus,
  IconUsers,
  IconSearch,
  IconTrash,
  IconWarning,
  IconEye,
  IconEyeOff,
  IconLock,
} from '../components/icons';

type RoleName = 'superadmin' | 'admin' | 'user' | 'viewer';

interface UserRow {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  role: { id: number; name: RoleName };
  _count: { sessions: number };
}

interface CreateForm {
  username: string;
  password: string;
  displayName: string;
  email: string;
  roleName: RoleName;
}

interface EditForm {
  displayName: string;
  email: string;
  roleName: RoleName;
}

const ROLE_LABELS: Record<RoleName, string> = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  user: 'User',
  viewer: 'Viewer',
};

const ROLE_TONES: Record<RoleName, string> = {
  superadmin: 'bg-violet-50 text-violet-700 ring-violet-200',
  admin: 'bg-brand-50 text-brand-700 ring-brand-200',
  user: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  viewer: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const INITIAL_CREATE_FORM: CreateForm = {
  username: '',
  password: '',
  displayName: '',
  email: '',
  roleName: 'user',
};

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');
}

function formatDate(value: string | null): string {
  if (!value) return 'Never';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();

  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | RoleName>('all');
  const [actionUserId, setActionUserId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(INITIAL_CREATE_FORM);
  const [showCreatePw, setShowCreatePw] = useState(false);
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    displayName: '',
    email: '',
    roleName: 'user',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [pwTarget, setPwTarget] = useState<UserRow | null>(null);
  const [newPw, setNewPw] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  const [delTarget, setDelTarget] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deactivatingDeleteTarget, setDeactivatingDeleteTarget] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  async function load(showError = true) {
    try {
      const data = await api.get<UserRow[]>('/users');
      setRows(data);
    } catch (error: unknown) {
      if (showError) {
        toast.error(getErrorMessage(error, 'Failed to load users'));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const stats = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((user) => user.isActive).length,
      inactive: rows.filter((user) => !user.isActive).length,
      admins: rows.filter(
        (user) => user.role.name === 'admin' || user.role.name === 'superadmin'
      ).length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();

    return rows.filter((user) => {
      const matchesSearch =
        !needle ||
        user.username.toLowerCase().includes(needle) ||
        user.displayName.toLowerCase().includes(needle) ||
        (user.email ?? '').toLowerCase().includes(needle) ||
        user.role.name.toLowerCase().includes(needle);

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && user.isActive) ||
        (statusFilter === 'inactive' && !user.isActive);

      const matchesRole = roleFilter === 'all' || user.role.name === roleFilter;

      return matchesSearch && matchesStatus && matchesRole;
    });
  }, [rows, q, statusFilter, roleFilter]);

  const canCreate =
    createForm.username.trim().length >= 3 &&
    createForm.password.length >= 8 &&
    createForm.displayName.trim().length > 0 &&
    !creating;

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate) return;

    setCreating(true);

    try {
      await api.post('/users', {
        username: createForm.username.trim(),
        password: createForm.password,
        displayName: createForm.displayName.trim(),
        email: createForm.email.trim() || null,
        roleName: createForm.roleName,
      });

      toast.success('User created');
      setCreateOpen(false);
      setCreateForm(INITIAL_CREATE_FORM);
      setShowCreatePw(false);
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to create user'));
    } finally {
      setCreating(false);
    }
  }

  function openEdit(user: UserRow) {
    setEditTarget(user);
    setEditForm({
      displayName: user.displayName,
      email: user.email ?? '',
      roleName: user.role.name,
    });
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget || !editForm.displayName.trim()) {
      toast.error('Display name is required');
      return;
    }

    setSavingEdit(true);

    try {
      await api.patch(`/users/${editTarget.id}`, {
        displayName: editForm.displayName.trim(),
        email: editForm.email.trim(),
        roleName: editForm.roleName,
      });

      toast.success('User updated');
      setEditTarget(null);
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update user'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function toggleActive(user: UserRow) {
    if (user.id === me?.id || actionUserId) return;

    setActionUserId(user.id);

    try {
      await api.patch(`/users/${user.id}`, { isActive: !user.isActive });
      toast.success(user.isActive ? 'User deactivated' : 'User activated');
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update user status'));
    } finally {
      setActionUserId(null);
    }
  }

  function openPasswordReset(user: UserRow) {
    setPwTarget(user);
    setNewPw('');
    setShowNewPw(false);
  }

  async function submitPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pwTarget) return;

    if (newPw.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    setSavingPw(true);

    try {
      await api.post(`/users/${pwTarget.id}/password`, {
        password: newPw,
      });

      toast.success('Password reset successfully');
      setPwTarget(null);
      setNewPw('');
      await load();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to reset password'));
    } finally {
      setSavingPw(false);
    }
  }

  async function submitDelete() {
    if (!delTarget || deleting) return;

    setDeleting(true);

    try {
      await api.del(`/users/${delTarget.id}`);
      toast.success('User deleted');
      setDelTarget(null);
      await load();
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Failed to delete user');
      setDeleteError(message);
      toast.error(message);
    } finally {
      setDeleting(false);
    }
  }

  async function deactivateDeleteTarget() {
    if (!delTarget || deleting || deactivatingDeleteTarget || !delTarget.isActive) return;
    const target = delTarget;
    setDeactivatingDeleteTarget(true);
    setDeleteError('');
    try {
      await api.patch(`/users/${target.id}`, { isActive: false });
      toast.success('User deactivated. Historical records were preserved.');
      setDelTarget(null);
      await load();
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Failed to deactivate user');
      setDeleteError(message);
      toast.error(message);
    } finally {
      setDeactivatingDeleteTarget(false);
    }
  }

  function openDelete(user: UserRow) {
    setDeleteError('');
    setDelTarget(user);
  }

  function resetFilters() {
    setQ('');
    setStatusFilter('all');
    setRoleFilter('all');
  }

  return (
    <div className="users-page space-y-6">
      <PageHeader
        title="User management"
        subtitle="Manage staff accounts, permissions and account security."
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => setCreateOpen(true)}
          >
            <IconPlus size={16} />
            Add user
          </button>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard
          label="Total accounts"
          value={stats.total}
          detail="Registered users"
          icon={<IconUsers size={19} />}
          tone="slate"
        />
        <SummaryCard
          label="Active accounts"
          value={stats.active}
          detail="Can access the system"
          icon={<span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />}
          tone="green"
        />
        <SummaryCard
          label="Inactive accounts"
          value={stats.inactive}
          detail="Access disabled"
          icon={<span className="h-2.5 w-2.5 rounded-full bg-slate-400" />}
          tone="amber"
        />
        <SummaryCard
          label="Administrators"
          value={stats.admins}
          detail="Admin and superadmin roles"
          icon={<IconLock size={18} />}
          tone="violet"
        />
      </section>

      <section className="card overflow-hidden">
        <div className="space-y-4 border-b border-slate-100 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <IconSearch
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="form-input pl-9"
                placeholder="Search name, username, email or role…"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                aria-label="Search users"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex">
              <select
                className="form-input sm:w-36"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as typeof statusFilter)
                }
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>

              <select
                className="form-input sm:w-40"
                value={roleFilter}
                onChange={(event) =>
                  setRoleFilter(event.target.value as typeof roleFilter)
                }
                aria-label="Filter by role"
              >
                <option value="all">All roles</option>
                <option value="superadmin">Superadmin</option>
                <option value="admin">Admin</option>
                <option value="user">User</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-700">{filtered.length}</span>
              {' '}of <span className="font-semibold text-slate-700">{rows.length}</span> accounts
            </p>

            {(q || statusFilter !== 'all' || roleFilter !== 'all') && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-brand-700 hover:text-brand-800"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 p-5" aria-label="Loading users">
            {[0, 1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="flex animate-pulse items-center gap-3"
              >
                <div className="h-10 w-10 rounded-full bg-slate-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-36 rounded bg-slate-100" />
                  <div className="h-3 w-48 max-w-full rounded bg-slate-100" />
                </div>
                <div className="hidden h-6 w-20 rounded bg-slate-100 sm:block" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconUsers size={32} />}
            title={rows.length === 0 ? 'No users yet' : 'No users found'}
            description={
              rows.length === 0
                ? 'Create staff accounts and assign the right access level.'
                : 'Try another search or clear your filters.'
            }
            action={
              rows.length === 0 ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setCreateOpen(true)}
                >
                  <IconPlus size={14} />
                  Add first user
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={resetFilters}
                >
                  Clear filters
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[850px]">
              <thead>
                <tr>
                  <th>User account</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const isMe = user.id === me?.id;
                  const busy = actionUserId === user.id;

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            {initialsOf(user.displayName) || '?'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-slate-900">
                                {user.displayName}
                              </span>
                              {isMe && (
                                <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-700">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              @{user.username}
                            </p>
                            {user.email && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-slate-400">
                                {user.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${ROLE_TONES[user.role.name]}`}
                        >
                          {ROLE_LABELS[user.role.name]}
                        </span>
                      </td>

                      <td>
                        <StatusPill active={user.isActive} />
                      </td>

                      <td>
                        <span className="text-xs text-slate-500">
                          {formatDate(user.lastLoginAt)}
                        </span>
                      </td>

                      <td>
                        <div className="flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => openEdit(user)}
                            title={`Edit ${user.displayName}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => openPasswordReset(user)}
                            title={`Reset password for ${user.displayName}`}
                          >
                            Password
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => void toggleActive(user)}
                            disabled={isMe || Boolean(actionUserId)}
                            title={
                              isMe
                                ? 'You cannot deactivate your own account'
                                : user.isActive
                                  ? 'Deactivate account'
                                  : 'Activate account'
                            }
                          >
                            {busy
                              ? 'Saving…'
                              : user.isActive
                                ? 'Deactivate'
                                : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={() => openDelete(user)}
                            disabled={isMe}
                            title={
                              isMe
                                ? 'You cannot delete your own account'
                                : 'Delete account'
                            }
                            aria-label={`Delete ${user.displayName}`}
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="px-1 text-xs leading-5 text-slate-400">
        Give each staff member only the access they need. Deactivating an account
        is usually safer than deleting it because historical records may depend
        on that account.
      </p>

      {/* Create user */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!creating) setCreateOpen(false);
        }}
        title="Create staff account"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-user-form"
              className="btn-primary"
              disabled={!canCreate}
            >
              {creating ? 'Creating…' : 'Create account'}
            </button>
          </>
        }
      >
        <form
          id="create-user-form"
          onSubmit={submitCreate}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Username" required hint="At least 3 characters">
              <input
                className="form-input"
                value={createForm.username}
                onChange={(event) =>
                  setCreateForm({ ...createForm, username: event.target.value })
                }
                placeholder="e.g. kasun"
                minLength={3}
                maxLength={80}
                autoComplete="username"
                autoFocus
                required
              />
            </Field>

            <Field label="Display name" required>
              <input
                className="form-input"
                value={createForm.displayName}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    displayName: event.target.value,
                  })
                }
                placeholder="Kasun Perera"
                maxLength={150}
                required
              />
            </Field>
          </div>

          <Field id="create-user-password" label="Password" required hint="Use at least 8 characters.">
            <div className="relative">
              <IconLock
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="create-user-password"
                type={showCreatePw ? 'text' : 'password'}
                className="form-input pl-9 pr-10"
                value={createForm.password}
                onChange={(event) =>
                  setCreateForm({ ...createForm, password: event.target.value })
                }
                placeholder="Create a strong password"
                minLength={8}
                maxLength={200}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowCreatePw((value) => !value)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label={showCreatePw ? 'Hide password' : 'Show password'}
              >
                {showCreatePw ? <IconEyeOff size={16} /> : <IconEye size={16} />}
              </button>
            </div>
          </Field>

          <Field label="Email" hint="Optional">
            <input
              type="email"
              className="form-input"
              value={createForm.email}
              onChange={(event) =>
                setCreateForm({ ...createForm, email: event.target.value })
              }
              placeholder="staff@example.com"
              maxLength={254}
              autoComplete="email"
            />
          </Field>

          <Field label="Access role" required>
            <select
              className="form-input"
              value={createForm.roleName}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  roleName: event.target.value as RoleName,
                })
              }
            >
              <option value="viewer">Viewer — read-only access</option>
              <option value="user">User — daily operational tasks</option>
              <option value="admin">Admin — administrative access</option>
              <option value="superadmin">Superadmin — full system access</option>
            </select>
            <p className="form-hint">
              Assign the lowest permission level needed for the staff member.
            </p>
          </Field>
        </form>
      </Modal>

      {/* Edit user */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          if (!savingEdit) setEditTarget(null);
        }}
        title={editTarget ? `Edit ${editTarget.displayName}` : 'Edit user'}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditTarget(null)}
              disabled={savingEdit}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-user-form"
              className="btn-primary"
              disabled={savingEdit || !editForm.displayName.trim()}
            >
              {savingEdit ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        {editTarget && (
          <form
            id="edit-user-form"
            onSubmit={submitEdit}
            className="space-y-4"
          >
            <Field label="Username" hint="Usernames cannot be changed.">
              <input
                className="form-input"
                value={editTarget.username}
                disabled
              />
            </Field>

            <Field label="Display name" required>
              <input
                className="form-input"
                value={editForm.displayName}
                onChange={(event) =>
                  setEditForm({ ...editForm, displayName: event.target.value })
                }
                maxLength={150}
                required
                autoFocus
              />
            </Field>

            <Field label="Email">
              <input
                type="email"
                className="form-input"
                value={editForm.email}
                onChange={(event) =>
                  setEditForm({ ...editForm, email: event.target.value })
                }
                maxLength={254}
              />
            </Field>

            <Field label="Access role" required>
              <select
                className="form-input"
                value={editForm.roleName}
                onChange={(event) =>
                  setEditForm({
                    ...editForm,
                    roleName: event.target.value as RoleName,
                  })
                }
              >
                <option value="viewer">Viewer</option>
                <option value="user">User</option>
                <option value="admin">Admin</option>
                <option value="superadmin">Superadmin</option>
              </select>
            </Field>

            {editTarget.id === me?.id && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Be careful when changing your own role. Your permissions may
                change immediately after saving.
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* Reset password */}
      <Modal
        open={Boolean(pwTarget)}
        onClose={() => {
          if (!savingPw) setPwTarget(null);
        }}
        title={pwTarget ? `Reset password` : 'Reset password'}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPwTarget(null)}
              disabled={savingPw}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reset-password-form"
              className="btn-primary"
              disabled={savingPw || newPw.length < 8}
            >
              {savingPw ? 'Resetting…' : 'Reset password'}
            </button>
          </>
        }
      >
        {pwTarget && (
          <form
            id="reset-password-form"
            onSubmit={submitPasswordReset}
            className="space-y-4"
          >
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <IconWarning size={18} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">
                  Reset password for {pwTarget.displayName}
                </p>
                <p className="mt-1 leading-5">
                  Make sure the new password is shared securely. Whether active
                  sessions are revoked depends on the backend password-reset
                  implementation.
                </p>
              </div>
            </div>

            <Field id="reset-user-password" label="New password" required hint="At least 8 characters.">
              <div className="relative">
                <IconLock
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="reset-user-password"
                  type={showNewPw ? 'text' : 'password'}
                  className="form-input pl-9 pr-10"
                  value={newPw}
                  onChange={(event) => setNewPw(event.target.value)}
                  placeholder="Enter a new password"
                  minLength={8}
                  maxLength={200}
                  autoComplete="new-password"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label={showNewPw ? 'Hide password' : 'Show password'}
                >
                  {showNewPw ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                </button>
              </div>
            </Field>
          </form>
        )}
      </Modal>

      {/* Delete user */}
      <Modal
        open={Boolean(delTarget)}
        onClose={() => {
          if (!deleting && !deactivatingDeleteTarget) setDelTarget(null);
        }}
        title="Delete user account?"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setDelTarget(null)}
              disabled={deleting || deactivatingDeleteTarget}
            >
              Cancel
            </button>
            {delTarget?.isActive && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void deactivateDeleteTarget()}
                disabled={deleting || deactivatingDeleteTarget}
              >
                {deactivatingDeleteTarget ? 'Deactivating…' : 'Deactivate instead'}
              </button>
            )}
            <button
              type="button"
              className="btn-danger"
              onClick={() => void submitDelete()}
              disabled={deleting || deactivatingDeleteTarget}
            >
              <IconTrash size={14} />
              {deleting ? 'Deleting…' : 'Delete account'}
            </button>
          </>
        }
      >
        {delTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
              <IconWarning size={19} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">This action cannot be undone.</p>
                <p className="mt-1 leading-5">
                  If historical business or audit records refer to this account,
                  deletion will be blocked. Deactivate it instead to prevent sign-in
                  while preserving those records.
                </p>
              </div>
            </div>

            {deleteError && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
                {deleteError}
              </p>
            )}

            <div className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Account to delete
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {delTarget.displayName}
              </p>
              <p className="text-slate-500">@{delTarget.username}</p>
              <div className="mt-3">
                <span
                  className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset ${ROLE_TONES[delTarget.role.name]}`}
                >
                  {ROLE_LABELS[delTarget.role.name]}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: number;
  detail: string;
  icon: React.ReactNode;
  tone: 'slate' | 'green' | 'amber' | 'violet';
}) {
  const tones = {
    slate: 'bg-slate-50 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    violet: 'bg-violet-50 text-violet-700',
  };

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-400">{detail}</p>
        </div>
        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${
        active
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-slate-100 text-slate-500'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          active ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
      />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function Field({
  id,
  label,
  required,
  hint,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  const generatedId = useId();
  const isNativeControl =
    isValidElement(children) &&
    ['input', 'select', 'textarea'].includes(children.type as string);
  const existingId = isNativeControl
    ? (children as ReactElement<{ id?: string }>).props.id
    : undefined;
  const controlId = id ?? existingId ?? (isNativeControl ? generatedId : undefined);
  const labeledChildren =
    isNativeControl && !existingId && controlId
      ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
      : children;

  return (
    <div>
      <label htmlFor={controlId} className="form-label">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {labeledChildren}
      {hint && <p className="form-hint">{hint}</p>}
    </div>
  );
}

