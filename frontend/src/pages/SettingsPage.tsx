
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

const EMPTY_BUSINESS: BusinessInfo = {
  name: '',
  tagline: '',
  address: '',
  phone: '',
  email: '',
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatLKR(value: number) {
  return `Rs. ${value.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function SettingsPage() {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPacking, setSavingPacking] = useState(false);

  const [form, setForm] = useState<BusinessInfo>(EMPTY_BUSINESS);
  // Keep the input as a string so clearing it doesn't produce NaN.
  const [packingCharge, setPackingCharge] = useState('50');

  async function load() {
    setLoading(true);

    try {
      const [business, packing] = await Promise.all([
        api.get<BusinessResponse>('/settings/business'),
        api.get<{ packingCharge: number }>('/settings/packing'),
      ]);

      setForm({
        name: business.name ?? '',
        tagline: business.tagline ?? '',
        address: business.address ?? '',
        phone: business.phone ?? '',
        email: business.email ?? '',
      });

      setPackingCharge(String(packing.packingCharge ?? 50));
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to load settings'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsedPackingCharge = Number(packingCharge);

  const canSaveBusiness = form.name.trim().length > 0 && !saving;

  const canSavePacking =
    packingCharge.trim() !== '' &&
    Number.isFinite(parsedPackingCharge) &&
    parsedPackingCharge >= 0 &&
    !savingPacking;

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
      toast.error(errorMessage(error, 'Failed to save business details'));
    } finally {
      setSaving(false);
    }
  }

  async function submitPacking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSavePacking) {
      toast.error('Enter a valid packing charge of zero or more.');
      return;
    }

    setSavingPacking(true);

    try {
      await api.patch('/settings/packing', {
        packingCharge: parsedPackingCharge,
      });

      toast.success('Packing charge updated');
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Failed to update packing charge'));
    } finally {
      setSavingPacking(false);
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
        <div className="card h-48 animate-pulse bg-slate-50" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Configure your business information and default student-package packing charge."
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

        <form onSubmit={submitBusiness} className="space-y-5 p-4 sm:p-5">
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
              This is a preview of your business information, not the complete
              printed bill layout.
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

      {/* Packing charge */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <PackingIcon />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Packing charge
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Default charge for new student packages.
            </p>
          </div>
        </div>

        <form onSubmit={submitPacking} className="space-y-5 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-3">
              <div>
                <label className="form-label" htmlFor="packing-charge">
                  Default amount (LKR)
                </label>
                <div className="relative max-w-sm">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-slate-500">
                    Rs.
                  </span>
                  <input
                    id="packing-charge"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    className="form-input pl-12 text-base font-semibold tabular-nums"
                    value={packingCharge}
                    onChange={(event) => setPackingCharge(event.target.value)}
                    aria-describedby="packing-charge-hint"
                    required
                  />
                </div>
                <p id="packing-charge-hint" className="form-hint">
                  Enter zero or a positive amount. Decimal values are allowed.
                </p>
                {packingCharge.trim() !== '' &&
                  (!Number.isFinite(parsedPackingCharge) ||
                    parsedPackingCharge < 0) && (
                    <p className="mt-1.5 text-xs text-red-600">
                      Please enter a valid amount of zero or more.
                    </p>
                  )}
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">
                  One charge per student package
                </p>
                <p className="mt-1 text-xs leading-5 text-amber-800">
                  This is a single fixed packing charge per package, not a
                  charge for every individual item. The saved default is used
                  when creating new sales.
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Current input
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                  {packingCharge.trim() !== '' &&
                  Number.isFinite(parsedPackingCharge) &&
                  parsedPackingCharge >= 0
                    ? formatLKR(parsedPackingCharge)
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Packing charge for one package
                </p>
              </div>

              <div className="mt-5 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-500">Packages</span>
                  <span className="font-medium text-slate-700">1</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-500">Packing total</span>
                  <span className="font-semibold text-slate-900">
                    {packingCharge.trim() !== '' &&
                    Number.isFinite(parsedPackingCharge) &&
                    parsedPackingCharge >= 0
                      ? formatLKR(parsedPackingCharge)
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-400">
              Applies to new sales after saving.
            </p>
            <button
              type="submit"
              className="btn-primary justify-center"
              disabled={!canSavePacking}
            >
              <IconCheck size={16} />
              {savingPacking ? 'Saving…' : 'Save packing charge'}
            </button>
          </div>
        </form>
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

function PackingIcon() {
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
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 8 9 5 9-5" />
      <path d="M3 8v9l9 5 9-5V8" />
      <path d="M12 13v9" />
    </svg>
  );
}

