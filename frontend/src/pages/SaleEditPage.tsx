import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { validateSaleEditForm } from '../lib/sale-edit-validation';
import PageHeader from '../components/ui/PageHeader';
import { useToast } from '../components/ui/Toast';

interface ItemOption {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string;
  sellingPrice: string;
  inventory?: { quantity: number } | null;
}

interface SaleDetail {
  id: string;
  saleNumber: string;
  status: string;
  canEdit: boolean;
  editVersion: string;
  subtotal: string;
  packingCharge: string;
  grandTotal: string;
  notes?: string | null;
  student: {
    studentNumber: string;
    barcode?: string | null;
    fullName: string;
    company: {
      packingChargeEnabled: boolean;
    };
  };
  items: Array<{
    itemId: string;
    quantity: number;
    unitPrice: string;
    item: { id: string; sku: string; nameEn: string; nameSi: string; sellingPrice: string };
  }>;
}

interface LineState {
  itemId: string;
  quantity: number;
  unitPrice: string;
}

const money = (value: string | number) => {
  const amount = Number(value || 0);
  return `Rs. ${amount.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

function getUpdateError(reason: unknown): { status?: number; message: string } {
  const failure: {
    status?: unknown;
    body?: { issues?: unknown };
  } =
    reason && typeof reason === 'object'
      ? reason as { status?: unknown; body?: { issues?: unknown } }
      : {};
  const issueMessages = Array.isArray(failure.body?.issues)
    ? failure.body.issues.flatMap((issue: unknown) => {
        if (!issue || typeof issue !== 'object' || !('message' in issue)) {
          return [];
        }
        const path = 'path' in issue && Array.isArray(issue.path)
          ? issue.path.join('.')
          : '';
        const message = String(issue.message);
        return [path ? `${path}: ${message}` : message];
      })
    : [];
  const baseMessage =
    reason instanceof Error ? reason.message : 'Unable to update the sale.';
  const message =
    issueMessages.length > 0
      ? `Validation failed: ${issueMessages.join('; ')}`
      : baseMessage;

  return {
    status: typeof failure.status === 'number' ? failure.status : undefined,
    message,
  };
}

export default function SaleEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { active, loading: companyLoading } = useCompany();
  const toast = useToast();

  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [items, setItems] = useState<ItemOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [studentNumber, setStudentNumber] = useState('');
  const [barcode, setBarcode] = useState('');
  const [fullName, setFullName] = useState('');
  const [notes, setNotes] = useState('');
  const [packingCharge, setPackingCharge] = useState('0');
  const [lines, setLines] = useState<LineState[]>([]);

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!id || !active) {
        if (!ignore) setLoading(false);
        return;
      }

      try {
        const saleResult = await api.get<SaleDetail>(`/sales/${id}`);
        if (ignore) return;

        setSale(saleResult);
        setStudentNumber(saleResult.student.studentNumber);
        setBarcode(saleResult.student.barcode ?? '');
        setFullName(saleResult.student.fullName ?? '');
        setNotes(saleResult.notes ?? '');
        setPackingCharge(String(Number(saleResult.packingCharge ?? 0)));
        if (!saleResult.canEdit || saleResult.status === 'void') return;

        const itemResult = await api.get<ItemOption[]>(
          `/sales/${saleResult.id}/edit-items`,
        );
        if (ignore) return;
        setItems(itemResult);
        setLines(
          saleResult.items.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unitPrice: String(Number(line.unitPrice || 0)),
          })),
        );
      } catch (reason: unknown) {
        const message = reason instanceof Error ? reason.message : 'Unable to load the sale';
        setError(message);
        toast.error(message);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void load();
    return () => {
      ignore = true;
    };
  }, [active, id, toast]);

  const itemMap = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  function adjustLine(index: number, patch: Partial<LineState>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function addLine() {
    const defaultItem = items[0];
    setLines((current) => [
      ...current,
      {
        itemId: defaultItem?.id ?? '',
        quantity: 1,
        unitPrice: defaultItem?.sellingPrice ?? '0',
      },
    ]);
  }

  function removeLine(index: number) {
    setLines((current) => current.filter((_, i) => i !== index));
  }

  const subtotal = useMemo(() => {
    return lines.reduce((sum, line) => {
      const quantity = Number(line.quantity || 0);
      const unitPrice = Number(line.unitPrice || 0);
      return sum + quantity * unitPrice;
    }, 0);
  }, [lines]);

  const grandTotal = useMemo(() => subtotal + Number(packingCharge || 0), [packingCharge, subtotal]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!id || !sale || !active) return;

    const validationError = validateSaleEditForm({
      studentNumber,
      barcode,
      fullName,
      notes,
      packingCharge,
      packingChargeEnabled: sale.student.company.packingChargeEnabled,
      lines,
      activeItemIds: new Set(items.map((item) => item.id)),
    });

    if (validationError) {
      setError(validationError);
      toast.error(validationError);
      return;
    }

    if (!sale.canEdit) {
      setError('You do not have permission to edit this sale.');
      return;
    }

    if (sale.status === 'void') {
      setError('Voided sales cannot be edited.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await api.patch(`/sales/${id}`, {
        expectedRevision: sale.editVersion,
        studentNumber: studentNumber.trim(),
        barcode: barcode.trim() || null,
        fullName: fullName.trim(),
        notes: notes.trim() || null,
        packingCharge: Number(packingCharge || 0),
        items: lines.map((line) => ({
          itemId: line.itemId,
          quantity: Number(line.quantity),
          unitPrice: Number(line.unitPrice),
        })),
      });

      toast.success('Sale updated successfully.');
      navigate(`/sales/${id}`);
    } catch (reason: unknown) {
      const { status, message: errorMessage } = getUpdateError(reason);
      const message =
        status === 409 && /sale changed since it was loaded/i.test(errorMessage)
          ? 'This sale changed after you opened it. Reload the sale before making another edit.'
          : errorMessage;
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (companyLoading || loading) {
    return <div className="p-8 text-sm text-slate-500">Loading sale…</div>;
  }

  if (!active) return <Navigate to="/" replace />;
  if (!sale) return <div className="p-8 text-sm text-slate-500">Sale not found.</div>;
  if (!sale.canEdit) return <Navigate to={`/sales/${sale.id}`} replace />;
  if (sale.status === 'void') {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <PageHeader title={`Edit sale — ${sale.saleNumber}`} />
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Voided sales cannot be edited.
        </div>
        <Link to={`/sales/${sale.id}`} className="btn-secondary">Back to invoice</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        title={`Edit sale — ${sale.saleNumber}`}
        subtitle="Update the student record and sale details while preserving the original invoice metadata."
      />

      <div className="flex flex-wrap gap-2">
        <Link to={`/sales/${sale.id}`} className="btn-secondary">
          Back to invoice
        </Link>
      </div>

      <form onSubmit={submit} className="card space-y-6 p-5 sm:p-6">
        <section className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Student details</h2>
            <p className="mt-1 text-xs text-slate-500">These values update the Student record for all related sales.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="form-label">Student number</label>
              <input className="form-input" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} />
            </div>
            <div>
              <label className="form-label">Barcode</label>
              <input className="form-input" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Optional" />
            </div>
            <div className="sm:col-span-2">
              <label className="form-label">Full name</label>
              <input className="form-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Optional" />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sale items</h2>
              <p className="mt-1 text-xs text-slate-500">Adjust quantities and selling prices for the current invoice.</p>
            </div>
            <button type="button" onClick={addLine} className="btn-secondary btn-sm">Add item</button>
          </div>

          {lines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">No items selected.</div>
          ) : (
            <div className="space-y-3">
              {lines.map((line, index) => {
                const option = itemMap.get(line.itemId) ?? items.find((item) => item.id === line.itemId);
                const available = option?.inventory?.quantity ?? 0;

                return (
                  <div key={`${line.itemId}-${index}`} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 md:grid-cols-[1.8fr_0.8fr_1fr_auto]">
                    <div>
                      <label className="form-label">Item</label>
                      <select
                        className="form-input"
                        value={line.itemId}
                        onChange={(e) => adjustLine(index, { itemId: e.target.value, unitPrice: itemMap.get(e.target.value)?.sellingPrice ?? '0' })}
                      >
                        <option value="">Select item</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>{item.nameEn} · {item.sku}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="form-label">Qty</label>
                      <input
                        className="form-input"
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => adjustLine(index, { quantity: Number(e.target.value || 0) })}
                      />
                    </div>

                    <div>
                      <label className="form-label">Unit price</label>
                      <input
                        className="form-input"
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) => adjustLine(index, { unitPrice: e.target.value })}
                      />
                    </div>

                    <div className="flex items-end justify-end gap-2">
                      <div className="text-right text-xs text-slate-500 md:mb-2">
                        {option ? `Stock: ${available}` : '—'}
                      </div>
                      <button type="button" className="btn-danger btn-sm" onClick={() => removeLine(index)}>
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="form-label">Packing charge</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="form-input"
              value={packingCharge}
              onChange={(e) => setPackingCharge(e.target.value)}
            />
          </div>
          <div>
            <label className="form-label">Notes</label>
            <textarea className="form-input min-h-24" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-sm text-slate-600">
            <span>Subtotal</span>
            <strong className="font-semibold text-slate-900">{money(subtotal)}</strong>
          </div>
          <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
            <span>Packing charge</span>
            <strong className="font-semibold text-slate-900">{money(packingCharge)}</strong>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-base font-semibold text-slate-900">
            <span>Grand total</span>
            <span>{money(grandTotal)}</span>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => navigate(`/sales/${sale.id}`)} disabled={saving}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
