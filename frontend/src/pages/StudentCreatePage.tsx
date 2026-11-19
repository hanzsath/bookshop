import { FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import { useToast } from '../components/ui/Toast';
import { IconArrowLeft, IconPlus } from '../components/icons';
import './StudentsPages.css';

export default function StudentCreatePage() {
  const { active, loading } = useCompany();
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState({
    studentNumber: '',
    barcode: '',
    fullName: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField(
    field: keyof typeof form,
    value: string,
  ) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!active) return;

    if (!form.studentNumber.trim() || !form.barcode.trim()) {
      setError('Student number and barcode are required.');
      return;
    }

    setSubmitting(true);

    try {
      await api.post('/students', {
        companyId: active.id,
        studentNumber: form.studentNumber.trim(),
        barcode: form.barcode.trim(),
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      });

      toast.success('Student created successfully.');
      navigate('/students');
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : 'Unable to create student.';
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading company…</div>;
  }

  if (!active) return <Navigate to="/" replace />;

  return (
    <div className="student-create-page mx-auto max-w-3xl space-y-5">
      <PageHeader
        title="Add Student"
        subtitle={`Create a student record for ${active.name}.`}
      />

      <button
        type="button"
        onClick={() => navigate('/students')}
        className="btn-secondary"
      >
        <IconArrowLeft size={16} />
        Back to Students
      </button>

      <form onSubmit={submit} className="card space-y-5 p-5 sm:p-6">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Student identification
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Student number must be unique within this company. Barcode numbers may be reused.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="form-label" htmlFor="student-number">
              Student number <span className="text-red-500">*</span>
            </label>
            <input
              id="student-number"
              className="form-input"
              value={form.studentNumber}
              onChange={(e) => updateField('studentNumber', e.target.value)}
              placeholder="e.g. 000123"
              maxLength={50}
              autoComplete="off"
              required
            />
          </div>

          <div>
            <label className="form-label" htmlFor="student-barcode">
              Barcode <span className="text-red-500">*</span>
            </label>
            <input
              id="student-barcode"
              className="form-input"
              value={form.barcode}
              onChange={(e) => updateField('barcode', e.target.value)}
              placeholder="Scan or enter barcode"
              maxLength={100}
              autoComplete="off"
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label className="form-label" htmlFor="student-name">
              Full name <span className="text-xs font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="student-name"
              className="form-input"
              value={form.fullName}
              onChange={(e) => updateField('fullName', e.target.value)}
              placeholder="Student's full name"
              maxLength={200}
              autoComplete="name"
            />
          </div>

          <div>
            <label className="form-label" htmlFor="student-phone">Phone</label>
            <input
              id="student-phone"
              className="form-input"
              type="tel"
              value={form.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              maxLength={30}
              autoComplete="tel"
              placeholder="Optional"
            />
          </div>

          <div>
            <label className="form-label" htmlFor="student-email">Email</label>
            <input
              id="student-email"
              className="form-input"
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              maxLength={254}
              autoComplete="email"
              placeholder="Optional"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="form-label" htmlFor="student-address">Address</label>
            <input
              id="student-address"
              className="form-input"
              value={form.address}
              onChange={(e) => updateField('address', e.target.value)}
              autoComplete="street-address"
              placeholder="Optional"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="form-label" htmlFor="student-notes">Notes</label>
            <textarea
              id="student-notes"
              className="form-input min-h-24"
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              placeholder="Optional notes"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => navigate('/students')}
            className="btn-secondary justify-center"
            disabled={submitting}
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary justify-center disabled:cursor-not-allowed disabled:opacity-60"
          >
            <IconPlus size={16} />
            {submitting ? 'Creating student…' : 'Create Student'}
          </button>
        </div>
      </form>
    </div>
  );
}
