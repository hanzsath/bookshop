import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import { useToast } from '../components/ui/Toast';
import { IconCheck } from '../components/icons';

interface BusinessInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
}

interface BusinessResponse extends BusinessInfo {}

interface OtherInvoiceSettings {
  prefix: string;
  salesPersonName: string;
  businessEmail: string;
  bankAccountDetails: string;
  bankBranch: string;
  businessPhone: string;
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
  bankAccountDetails: '',
  bankBranch: '',
  businessPhone: '',
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function SettingsPage() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<BusinessInfo>(EMPTY_BUSINESS);

  const [otherSettings, setOtherSettings] =
    useState<OtherInvoiceSettings>(EMPTY_OTHER_INVOICE_SETTINGS);
  const [otherSettingsLoading, setOtherSettingsLoading] = useState(true);
  const [savingOtherSettings, setSavingOtherSettings] = useState(false);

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

  async function loadOtherInvoiceSettings() {
    setOtherSettingsLoading(true);

    try {
      const settings = await api.get<Partial<OtherInvoiceSettings>>(
        '/settings/other-invoices',
      );

      setOtherSettings({
        prefix: settings.prefix ?? 'KE',
        salesPersonName: settings.salesPersonName ?? '',
        businessEmail: settings.businessEmail ?? '',
        bankAccountDetails: settings.bankAccountDetails ?? '',
        bankBranch: settings.bankBranch ?? '',
        businessPhone: settings.businessPhone ?? '',
      });
    } catch (error: unknown) {
      toast.error(
        errorMessage(error, 'Failed to load Others invoice settings'),
      );
    } finally {
      setOtherSettingsLoading(false);
    }
  }

  useEffect(() => {
    void load();
    void loadOtherInvoiceSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

    if (savingOtherSettings) return;

    setSavingOtherSettings(true);

    try {
      await api.patch('/settings/other-invoices', {
        prefix: otherSettings.prefix.trim().toUpperCase(),
        salesPersonName: otherSettings.salesPersonName.trim() || null,
        businessEmail: otherSettings.businessEmail.trim() || null,
        bankAccountDetails: otherSettings.bankAccountDetails.trim() || null,
        bankBranch: otherSettings.bankBranch.trim() || null,
        businessPhone: otherSettings.businessPhone.trim() || null,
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

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="h-7 w-36 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-100" />
        </div>

        <div className="card h-72 animate-pulse bg-slate-50" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage your business information and invoice identity."
      />

      {/* Business details */}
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

      {/* Others invoice settings */}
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

              <div className="sm:col-span-2">
                <label className="form-label" htmlFor="other-bank-account">
                  Bank account details
                </label>
                <textarea
                  id="other-bank-account"
                  className="form-input"
                  rows={3}
                  value={otherSettings.bankAccountDetails}
                  onChange={(event) =>
                    setOtherSettings({
                      ...otherSettings,
                      bankAccountDetails: event.target.value,
                    })
                  }
                  maxLength={300}
                  placeholder="Bank name, account name and account number"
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
    </div>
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
