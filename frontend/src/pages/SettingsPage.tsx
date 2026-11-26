import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import { useToast } from '../components/ui/Toast';
import { IconCheck } from '../components/icons';
import Modal from '../components/ui/Modal';
import {
  MAINTENANCE_DURATION_PRESETS,
  validateMaintenanceDurationInput,
} from '../lib/maintenance-ui';
import './SettingsPage.css';

interface BusinessInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
}

interface BusinessResponse extends BusinessInfo {}

interface LogoResponse {
  exists: boolean;
  url: string | null;
  updatedAt: string | null;
}

interface OtherInvoiceSettings {
  prefix: string;
  salesPersonName: string;
  businessEmail: string;
  bankName: string;
  bankAccountHolderName: string;
  bankAccountNumber: string;
  bankBranch: string;
  businessPhone: string;
}

interface MaintenanceSettings {
  enabled: boolean;
  message: string;
  enabledAt: string | null;
  estimatedEndAt: string | null;
  updatedAt: string;
}

const EMPTY_BUSINESS: BusinessInfo = {
  name: '',
  tagline: '',
  address: '',
  phone: '',
  email: '',
};

const EMPTY_OTHER_INVOICE_SETTINGS: OtherInvoiceSettings = {
  prefix: 'KE',
  salesPersonName: '',
  businessEmail: '',
  bankName: '',
  bankAccountHolderName: '',
  bankAccountNumber: '',
  bankBranch: '',
  businessPhone: '',
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatMaintenanceDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Intl.DateTimeFormat('en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Colombo',
  }).format(new Date(value));
}

export default function SettingsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canEditBusiness = hasPermission(user, 'settings:edit');
  const canEditInvoices = hasPermission(user, 'other-invoices:settings');
  const canManageMaintenance = user?.role === 'superadmin';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<BusinessInfo>(EMPTY_BUSINESS);

  const [otherSettings, setOtherSettings] =
    useState<OtherInvoiceSettings>(EMPTY_OTHER_INVOICE_SETTINGS);
  const [otherSettingsLoading, setOtherSettingsLoading] = useState(true);
  const [otherSettingsError, setOtherSettingsError] = useState<string | null>(null);
  const [savingOtherSettings, setSavingOtherSettings] = useState(false);

  const [logoInfo, setLogoInfo] = useState<LogoResponse>({
    exists: false,
    url: null,
    updatedAt: null,
  });
  const [logoLoading, setLogoLoading] = useState(true);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoRemoving, setLogoRemoving] = useState(false);
  const [maintenance, setMaintenance] = useState<MaintenanceSettings>({
    enabled: false,
    message: 'We are carrying out scheduled maintenance. Please try again soon.',
    enabledAt: null,
    estimatedEndAt: null,
    updatedAt: '',
  });
  const [maintenanceDurationDraft, setMaintenanceDurationDraft] = useState('');
  const [maintenanceDurationError, setMaintenanceDurationError] = useState('');
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  const [maintenanceSaving, setMaintenanceSaving] = useState(false);
  const [confirmMaintenanceEnable, setConfirmMaintenanceEnable] = useState(false);

  async function loadMaintenanceSettings() {
    if (!canManageMaintenance) return;
    setMaintenanceLoading(true);
    try {
      const state = await api.get<MaintenanceSettings>('/maintenance/settings');
      setMaintenance(state);
    } catch (error) {
      toast.error(errorMessage(error, 'Failed to load maintenance settings'));
    } finally {
      setMaintenanceLoading(false);
    }
  }

  async function saveMaintenance(enabled: boolean, confirmed = false) {
    if (maintenanceSaving) return;
    const duration = validateMaintenanceDurationInput(maintenanceDurationDraft);
    if (!duration.valid) {
      setMaintenanceDurationError(duration.message);
      return;
    }
    setMaintenanceDurationError('');
    setMaintenanceSaving(true);
    const submittedMessage = maintenance.message.trim();
    try {
      const saved = await api.put<MaintenanceSettings>('/maintenance/settings', {
        enabled,
        message: submittedMessage,
        ...(confirmed ? { confirmed: true } : {}),
        ...(enabled && duration.minutes !== null ? { durationMinutes: duration.minutes } : {}),
      });
      setMaintenance(saved);
      setMaintenanceDurationDraft('');
      setConfirmMaintenanceEnable(false);
      toast.success(saved.enabled ? 'Maintenance mode enabled' : 'Maintenance mode disabled');
    } catch (error) {
      const status = (error as { status?: unknown })?.status;
      if (typeof status === 'number' && status >= 400 && status < 500) {
        toast.error(errorMessage(error, 'Maintenance settings were rejected'));
      } else {
        // A connection or server error can happen after the transaction has
        // committed. Re-read authoritative state before telling the user to retry.
        try {
          const current = await api.get<MaintenanceSettings>('/maintenance/settings');
          setMaintenance((form) => ({
            ...current,
            message: form.message === submittedMessage ? current.message : form.message,
          }));
          toast.error('The save response failed. Current server settings were reloaded; review them before retrying.');
        } catch {
          toast.error('The save response failed and the current settings could not be confirmed. Refresh Settings before retrying.');
        }
      }
    } finally {
      setMaintenanceSaving(false);
    }
  }

  async function load() {
    setLoading(true);

    try {
      const business = await api.get<BusinessResponse>(
        '/settings/business',
      );

      setForm({
        name: business.name ?? '',
        tagline: business.tagline ?? '',
        address: business.address ?? '',
        phone: business.phone ?? '',
        email: business.email ?? '',
      });
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to load settings'));
    } finally {
      setLoading(false);
    }
  }

  async function loadLogo() {
    setLogoLoading(true);

    try {
      const logo = await api.get<LogoResponse>('/settings/logo');
      setLogoInfo(logo);
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to load business logo'));
    } finally {
      setLogoLoading(false);
    }
  }

  async function loadOtherInvoiceSettings() {
    setOtherSettingsLoading(true);
    setOtherSettingsError(null);

    try {
      const settings = await api.get<Partial<OtherInvoiceSettings>>(
        '/settings/other-invoices',
      );

      setOtherSettings({
        prefix: settings.prefix ?? 'KE',
        salesPersonName: settings.salesPersonName ?? '',
        businessEmail: settings.businessEmail ?? '',
        bankName: settings.bankName ?? '',
        bankAccountHolderName: settings.bankAccountHolderName ?? '',
        bankAccountNumber: settings.bankAccountNumber ?? '',
        bankBranch: settings.bankBranch ?? '',
        businessPhone: settings.businessPhone ?? '',
      });
    } catch (error: unknown) {
      setOtherSettingsError(errorMessage(error, 'Failed to load Others invoice settings'));
    } finally {
      setOtherSettingsLoading(false);
    }
  }

  useEffect(() => {
    if (canEditBusiness) {
      void load();
      void loadLogo();
    }
    if (canEditInvoices) void loadOtherInvoiceSettings();
    if (canManageMaintenance) void loadMaintenanceSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEditBusiness, canEditInvoices, canManageMaintenance]);

  const canSaveBusiness = form.name.trim().length > 0 && !saving;

  async function submitBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSaveBusiness) return;

    setSaving(true);

    try {
      await api.patch('/settings/business', {
        name: form.name.trim(),
        tagline: form.tagline.trim() || null,
        address: form.address.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
      });

      toast.success('Business details saved');
    } catch (error: unknown) {
      toast.error(
        errorMessage(error, 'Failed to save business details'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function submitOtherInvoiceSettings(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (savingOtherSettings || otherSettingsLoading || otherSettingsError) return;

    setSavingOtherSettings(true);

    try {
      const saved = await api.patch<Partial<OtherInvoiceSettings>>(
        '/settings/other-invoices',
        {
          prefix: otherSettings.prefix.trim().toUpperCase(),
          salesPersonName: otherSettings.salesPersonName.trim() || null,
          businessEmail: otherSettings.businessEmail.trim() || null,
          bankName: otherSettings.bankName.trim() || null,
          bankAccountHolderName: otherSettings.bankAccountHolderName.trim() || null,
          bankAccountNumber: otherSettings.bankAccountNumber.trim() || null,
          bankBranch: otherSettings.bankBranch.trim() || null,
          businessPhone: otherSettings.businessPhone.trim() || null,
        },
      );

      setOtherSettings({
        prefix: saved.prefix ?? 'KE',
        salesPersonName: saved.salesPersonName ?? '',
        businessEmail: saved.businessEmail ?? '',
        bankName: saved.bankName ?? '',
        bankAccountHolderName: saved.bankAccountHolderName ?? '',
        bankAccountNumber: saved.bankAccountNumber ?? '',
        bankBranch: saved.bankBranch ?? '',
        businessPhone: saved.businessPhone ?? '',
      });

      toast.success('Others invoice settings saved');
    } catch (error: unknown) {
      toast.error(
        errorMessage(error, 'Failed to save Others invoice settings'),
      );
    } finally {
      setSavingOtherSettings(false);
    }
  }

  async function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];

    if (!allowedTypes.includes(file.type)) {
      toast.error('Please select a PNG, JPEG or WebP image');
      event.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must not exceed 2 MB');
      event.target.value = '';
      return;
    }

    const formData = new FormData();
    formData.append('logo', file);

    setLogoUploading(true);

    try {
      const result = await api.upload<LogoResponse>(
        '/settings/logo',
        formData,
      );

      setLogoInfo(result);
      toast.success('Business logo uploaded successfully');
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to upload business logo'));
    } finally {
      setLogoUploading(false);
      event.target.value = '';
    }
  }

  async function removeLogo() {
    if (!logoInfo.exists || logoRemoving) return;

    if (!window.confirm('Are you sure you want to remove the business logo?')) {
      return;
    }

    setLogoRemoving(true);

    try {
      await api.del('/settings/logo');

      setLogoInfo({
        exists: false,
        url: null,
        updatedAt: null,
      });

      toast.success('Business logo removed');
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to remove business logo'));
    } finally {
      setLogoRemoving(false);
    }
  }

  if (loading) {
    return (
      <div className="settings-page space-y-5">
        <div className="space-y-2">
          <div className="h-7 w-36 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-100" />
        </div>

        <div className="card h-72 animate-pulse bg-slate-50" />
      </div>
    );
  }

  return (
    <div className="settings-page space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage your business information and invoice identity."
      />

      {canManageMaintenance && (
        <section className="card overflow-hidden">
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700" aria-hidden="true">
              <MaintenanceSettingsIcon />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">System maintenance</h2>
              <p className="mt-0.5 text-xs text-slate-500">Temporarily restrict business features for all non-superadmin accounts.</p>
            </div>
          </div>
          {maintenanceLoading ? (
            <div className="space-y-3 p-5" aria-label="Loading maintenance settings"><div className="h-5 w-40 animate-pulse rounded bg-slate-100" /><div className="h-20 animate-pulse rounded bg-slate-100" /></div>
          ) : (
            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{maintenance.enabled ? 'Maintenance is enabled' : 'Maintenance is disabled'}</p>
                  <p className="mt-1 text-xs text-slate-500">{formatMaintenanceDate(maintenance.enabledAt) ? `Current period started ${formatMaintenanceDate(maintenance.enabledAt)}` : 'Not enabled yet'}</p>
                  {maintenance.enabled && (
                    <p className="mt-1 text-xs text-slate-600">
                      {formatMaintenanceDate(maintenance.estimatedEndAt)
                        ? `Estimated completion ${formatMaintenanceDate(maintenance.estimatedEndAt)} (Sri Lanka time)`
                        : 'No estimated completion time is set'}
                    </p>
                  )}
                </div>
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-blue-700"
                    checked={maintenance.enabled}
                    disabled={maintenanceSaving}
                    onChange={(event) => event.target.checked
                      ? setConfirmMaintenanceEnable(true)
                      : void saveMaintenance(false)}
                    aria-label="Enable global maintenance mode"
                  />
                  {maintenance.enabled ? 'Enabled' : 'Enable maintenance'}
                </label>
              </div>
              <div>
                <label htmlFor="maintenance-message" className="form-label">Maintenance message</label>
                <textarea
                  id="maintenance-message"
                  className="form-input"
                  rows={3}
                  maxLength={500}
                  value={maintenance.message}
                  onChange={(event) => setMaintenance((current) => ({ ...current, message: event.target.value }))}
                  placeholder="Tell users why access is temporarily restricted"
                />
                <p className="form-hint">Shown while maintenance is active. Maximum 500 characters.</p>
              </div>
              <fieldset className="space-y-2">
                <legend className="form-label">Estimated duration (optional)</legend>
                <p className="form-hint">When enabling maintenance, leave this blank for no estimate. During active maintenance, a blank value keeps the current estimate.</p>
                <div className="maintenance-duration-presets" aria-label="Maintenance duration presets">
                  <button type="button" className="btn-secondary" aria-pressed={maintenanceDurationDraft === ''} onClick={() => { setMaintenanceDurationDraft(''); setMaintenanceDurationError(''); }}>
                    {maintenance.enabled && maintenance.estimatedEndAt ? 'Keep current estimate' : 'No estimate'}
                  </button>
                  {MAINTENANCE_DURATION_PRESETS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      className="btn-secondary"
                      aria-pressed={maintenanceDurationDraft === String(minutes)}
                      onClick={() => { setMaintenanceDurationDraft(String(minutes)); setMaintenanceDurationError(''); }}
                    >
                      {minutes < 60 ? `${minutes} minutes` : `${minutes} minutes (${minutes / 60} hour${minutes === 60 ? '' : 's'})`}
                    </button>
                  ))}
                </div>
                <div className="max-w-xs">
                  <label htmlFor="maintenance-custom-duration" className="form-label">Custom duration in minutes</label>
                  <input
                    id="maintenance-custom-duration"
                    className="form-input"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={1440}
                    step={1}
                    value={maintenanceDurationDraft}
                    onChange={(event) => {
                      const value = event.target.value;
                      const validation = validateMaintenanceDurationInput(value);
                      setMaintenanceDurationDraft(value);
                      setMaintenanceDurationError(validation.valid ? '' : validation.message);
                    }}
                    aria-invalid={Boolean(maintenanceDurationError)}
                    aria-describedby="maintenance-duration-help maintenance-duration-error"
                    placeholder="5–1440"
                  />
                  <p id="maintenance-duration-help" className="form-hint">Enter a whole number from 5 to 1440 minutes.</p>
                  {maintenanceDurationError && <p id="maintenance-duration-error" className="mt-1 text-sm text-red-700" role="alert">{maintenanceDurationError}</p>}
                </div>
              </fieldset>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">Authorized superadmins can inspect permitted records during maintenance. Business changes remain blocked.</p>
                <button type="button" className="btn-primary justify-center" disabled={maintenanceSaving || !maintenance.message.trim()} onClick={() => void saveMaintenance(maintenance.enabled, maintenance.enabled)}>
                  {maintenanceSaving ? 'Saving…' : 'Save maintenance settings'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Business details */}
      {canEditBusiness && (
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <BusinessIcon />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Business details
            </h2>

            <p className="mt-0.5 text-xs text-slate-500">
              Information displayed on printed invoices.
            </p>
          </div>
        </div>

        <form
          onSubmit={submitBusiness}
          className="space-y-5 p-4 sm:p-5"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="form-label" htmlFor="business-name">
                Business name <span className="text-red-500">*</span>
              </label>

              <input
                id="business-name"
                className="form-input"
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                maxLength={120}
                placeholder="Enter your business name"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="form-label" htmlFor="business-tagline">
                Tagline
              </label>

              <input
                id="business-tagline"
                className="form-input"
                value={form.tagline}
                onChange={(event) =>
                  setForm({ ...form, tagline: event.target.value })
                }
                maxLength={200}
                placeholder="e.g. School Supplies & Student Packages"
              />

              <p className="form-hint">
                A short description displayed below your business name.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="form-label" htmlFor="business-address">
                Address
              </label>

              <textarea
                id="business-address"
                className="form-input"
                rows={2}
                value={form.address}
                onChange={(event) =>
                  setForm({ ...form, address: event.target.value })
                }
                maxLength={300}
                placeholder="Business address"
              />
            </div>

            <div>
              <label className="form-label" htmlFor="business-phone">
                Phone number
              </label>

              <input
                id="business-phone"
                type="tel"
                className="form-input"
                value={form.phone}
                onChange={(event) =>
                  setForm({ ...form, phone: event.target.value })
                }
                maxLength={50}
                autoComplete="tel"
                placeholder="Contact number"
              />
            </div>

            <div>
              <label className="form-label" htmlFor="business-email">
                Email address
              </label>

              <input
                id="business-email"
                type="email"
                className="form-input"
                value={form.email}
                onChange={(event) =>
                  setForm({ ...form, email: event.target.value })
                }
                maxLength={254}
                autoComplete="email"
                placeholder="business@example.com"
              />
            </div>
          </div>

          {/* Live preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Invoice identity preview
              </p>

              <span className="rounded-md bg-white px-2 py-1 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200">
                Preview
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="break-words text-lg font-bold tracking-tight text-slate-900">
                {form.name.trim() || 'Your business name'}
              </p>

              {form.tagline.trim() && (
                <p className="mt-1 break-words text-sm text-slate-500">
                  {form.tagline}
                </p>
              )}

              {(form.address.trim() ||
                form.phone.trim() ||
                form.email.trim()) && (
                <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-500">
                  {form.address.trim() && <p>{form.address}</p>}
                  {form.phone.trim() && <p>Phone: {form.phone}</p>}
                  {form.email.trim() && <p>Email: {form.email}</p>}
                </div>
              )}
            </div>

            <p className="mt-2 text-xs leading-5 text-slate-500">
              This is a preview of your business information, not the
              complete printed bill layout.
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-400">
              Changes apply after saving.
            </p>

            <button
              type="submit"
              className="btn-primary justify-center"
              disabled={!canSaveBusiness}
            >
              <IconCheck size={16} />
              {saving ? 'Saving…' : 'Save business details'}
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Global business logo */}
      {canEditBusiness && (
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
            <LogoIcon />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Business logo
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              One shared logo for your business invoices and documents.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="grid min-h-36 w-full max-w-xs place-items-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            {logoLoading ? (
              <div className="h-24 w-40 animate-pulse rounded-lg bg-slate-200" />
            ) : logoInfo.exists && logoInfo.url ? (
              <img
                src={`${logoInfo.url}?v=${encodeURIComponent(logoInfo.updatedAt ?? '')}`}
                alt="Business logo preview"
                className="max-h-28 max-w-full object-contain"
              />
            ) : (
              <div className="text-center">
                <LogoIcon />
                <p className="mt-2 text-xs font-medium text-slate-500">
                  No business logo uploaded
                </p>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900">
              {logoInfo.exists ? 'Current logo' : 'Upload your business logo'}
            </h3>

            <p className="mt-1 text-xs leading-5 text-slate-500">
              Accepted formats: PNG, JPEG and WebP. Maximum file size: 2 MB.
              This logo is shared globally, not configured separately for
              individual companies.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <label className={`btn-primary cursor-pointer justify-center ${
                logoLoading || logoUploading || logoRemoving
                  ? 'pointer-events-none opacity-50'
                  : ''
              }`}>
                {logoUploading ? 'Uploading…' : logoInfo.exists ? 'Replace logo' : 'Upload logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={logoLoading || logoUploading || logoRemoving}
                  onChange={handleLogoChange}
                />
              </label>

              {logoInfo.exists && (
                <button
                  type="button"
                  onClick={removeLogo}
                  disabled={logoLoading || logoUploading || logoRemoving}
                  className="inline-flex items-center justify-center rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {logoRemoving ? 'Removing…' : 'Remove logo'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Others invoice settings */}
      {canEditInvoices && (
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <InvoiceSettingsIcon />
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Others invoice settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Configure invoice numbering and the business details shown on
              Others invoices.
            </p>
          </div>
        </div>

        {otherSettingsLoading ? (
          <div className="space-y-3 p-5">
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : otherSettingsError ? (
          <div className="space-y-3 p-5">
            <p role="alert" className="text-sm text-red-700">{otherSettingsError}</p>
            <button type="button" className="btn-primary" onClick={loadOtherInvoiceSettings}>
              Retry loading settings
            </button>
          </div>
        ) : (
          <form
            onSubmit={submitOtherInvoiceSettings}
            className="space-y-5 p-4 sm:p-5"
          >
            <div>
              <label className="form-label" htmlFor="other-invoice-prefix">
                Invoice prefix <span className="text-red-500">*</span>
              </label>
              <input
                id="other-invoice-prefix"
                className="form-input max-w-xs uppercase"
                value={otherSettings.prefix}
                onChange={(event) =>
                  setOtherSettings({
                    ...otherSettings,
                    prefix: event.target.value.toUpperCase(),
                  })
                }
                minLength={2}
                maxLength={10}
                pattern="[A-Z0-9]{2,10}"
                title="Use 2–10 uppercase letters or numbers."
                required
              />
              <p className="form-hint">
                Use 2–10 uppercase letters or numbers. This prefix applies to
                newly created Others invoices.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Invoice number preview
              </p>
              <p className="mt-2 font-mono text-xl font-bold tracking-wide text-slate-900">
                INV-{otherSettings.prefix.trim().toUpperCase() || 'KE'}-0001
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Example only. The actual number is assigned automatically
                when an invoice is created.
              </p>
            </div>

            <div className="border-t border-slate-100 pt-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Invoice business details
              </h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                These details are saved as a snapshot on each new invoice.
                Future changes will not alter previously created invoices.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="form-label" htmlFor="other-sales-person">
                  Sales person name
                </label>
                <input
                  id="other-sales-person"
                  className="form-input"
                  value={otherSettings.salesPersonName}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      salesPersonName: event.target.value,
                    })
                  }
                  maxLength={120}
                  placeholder="Sales person name"
                />
              </div>

              <div>
                <label className="form-label" htmlFor="other-business-email">
                  Business email
                </label>
                <input
                  id="other-business-email"
                  type="email"
                  className="form-input"
                  value={otherSettings.businessEmail}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      businessEmail: event.target.value,
                    })
                  }
                  maxLength={254}
                  placeholder="business@example.com"
                />
              </div>

              <div>
                <label className="form-label" htmlFor="other-business-phone">
                  Business phone
                </label>
                <input
                  id="other-business-phone"
                  type="tel"
                  className="form-input"
                  value={otherSettings.businessPhone}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      businessPhone: event.target.value,
                    })
                  }
                  maxLength={50}
                  placeholder="Contact number"
                />
              </div>

              <div className="sm:col-span-2 border-t border-slate-100 pt-4">
                <h4 className="text-sm font-semibold text-slate-900">
                  Bank details
                </h4>
                <p className="mt-1 text-xs text-slate-500">
                  These details are used on exported invoices.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label className="form-label" htmlFor="other-bank-name">
                  Bank name
                </label>
                <input
                  id="other-bank-name"
                  className="form-input"
                  value={otherSettings.bankName}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      bankName: event.target.value,
                    })
                  }
                  maxLength={150}
                  placeholder="Bank name"
                />
              </div>

              <div>
                <label className="form-label" htmlFor="other-bank-account-holder">
                  Account holder name
                </label>
                <input
                  id="other-bank-account-holder"
                  className="form-input"
                  value={otherSettings.bankAccountHolderName}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      bankAccountHolderName: event.target.value,
                    })
                  }
                  maxLength={150}
                  placeholder="Account holder name"
                />
              </div>

              <div>
                <label className="form-label" htmlFor="other-bank-account-number">
                  Account number
                </label>
                <input
                  id="other-bank-account-number"
                  className="form-input"
                  value={otherSettings.bankAccountNumber}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      bankAccountNumber: event.target.value,
                    })
                  }
                  maxLength={100}
                  placeholder="Account number"
                />
              </div>

              <div>
                <label className="form-label" htmlFor="other-bank-branch">
                  Bank branch
                </label>
                <input
                  id="other-bank-branch"
                  className="form-input"
                  value={otherSettings.bankBranch}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      bankBranch: event.target.value,
                    })
                  }
                  maxLength={150}
                  placeholder="Bank branch"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-400">
                Changes apply to newly created invoices.
              </p>
              <button
                type="submit"
                className="btn-primary justify-center"
                disabled={savingOtherSettings}
              >
                <IconCheck size={16} />
                {savingOtherSettings ? 'Saving…' : 'Save Others invoice settings'}
              </button>
            </div>
          </form>
        )}
      </section>
      )}

      <Modal
        open={confirmMaintenanceEnable}
        onClose={() => setConfirmMaintenanceEnable(false)}
        title="Confirm maintenance activation"
        description="Before enabling maintenance, confirm that all users have finished their work and no business operations are currently running."
        closeDisabled={maintenanceSaving}
        footer={(
          <>
            <button type="button" className="btn-secondary" disabled={maintenanceSaving} onClick={() => setConfirmMaintenanceEnable(false)}>Cancel</button>
            <button type="button" className="btn-primary" disabled={maintenanceSaving || !maintenance.message.trim() || !validateMaintenanceDurationInput(maintenanceDurationDraft).valid} onClick={() => void saveMaintenance(true, true)}>{maintenanceSaving ? 'Enabling…' : 'Confirm and enable'}</button>
          </>
        )}
      >
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">This is an operational reminder only; it does not detect or stop requests that have already started or external writers.</p>
      </Modal>
    </div>
  );
}

function MaintenanceSettingsIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2m0 14v2M3 12h2m14 0h2M5.64 5.64l1.42 1.42m9.88 9.88 1.42 1.42m0-12.72-1.42 1.42m-9.88 9.88-1.42 1.42"/><circle cx="12" cy="12" r="5"/><path strokeLinecap="round" d="M12 9v3l2 1"/></svg>;
}

function LogoIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </svg>
  );
}

function BusinessIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21v-5h6v5" />
      <path d="M9 9h.01M15 9h.01M9 12h.01M15 12h.01" />
    </svg>
  );
}

function InvoiceSettingsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 3h8l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M15 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}
