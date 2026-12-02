import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useCompany } from '../lib/company';
import { validateSaleEditForm } from '../lib/sale-edit-validation';
import PageHeader from '../components/ui/PageHeader';
import { useToast } from '../components/ui/Toast';
import './SaleEditPage.css';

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
    message?: unknown;
    body?: { error?: unknown };
  } =
    reason && typeof reason === 'object'
      ? reason as { status?: unknown; message?: unknown; body?: { error?: unknown } }
      : {};
  const apiMessage = typeof failure.body?.error === 'string'
    ? failure.body.error
    : typeof failure.message === 'string'
      ? failure.message
      : '';
  const message = /student number already exists/i.test(apiMessage)
    ? 'That student number is already in use for this company.'
    : failure.status === 403
      ? 'You do not have permission to edit this sale.'
      : failure.status === 400
        ? 'Please check the sale details and try again.'
        : 'Unable to update the sale. Please try again.';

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
  const [itemCatalogueLoaded, setItemCatalogueLoaded] = useState(false);
  const [addItemMessage, setAddItemMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [staleConflict, setStaleConflict] = useState(false);
  const [studentNumber, setStudentNumber] = useState('');
  const [barcode, setBarcode] = useState('');
  const [fullName, setFullName] = useState('');
  const [notes, setNotes] = useState('');
  const [packingCharge, setPackingCharge] = useState('0');
  const [lines, setLines] = useState<LineState[]>([]);
  const focusAddedLineRef = useRef(false);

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
        setItemCatalogueLoaded(true);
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

  useEffect(() => {
    if (!focusAddedLineRef.current || lines.length === 0) return;
    focusAddedLineRef.current = false;
    const itemSelect = document.getElementById(`sale-edit-item-${lines.length - 1}`);
    if (!(itemSelect instanceof HTMLSelectElement)) return;
    itemSelect.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
    itemSelect.focus({ preventScroll: true });
  }, [lines.length]);

  const itemMap = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  function adjustLine(index: number, patch: Partial<LineState>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function addLine() {
    if (!itemCatalogueLoaded) {
      setAddItemMessage('The item list is unavailable. Reload the sale before adding an item.');
      return;
    }
    if (items.length === 0) {
      setAddItemMessage('No eligible items are available to add to this sale.');
      return;
    }

    setAddItemMessage('');
    clearError();
    focusAddedLineRef.current = true;
    setLines((current) => [...current, { itemId: '', quantity: 1, unitPrice: '0' }]);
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

  function clearError() {
    setError(null);
    setStaleConflict(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!id || !sale || !active || saving || saved) return;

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
    clearError();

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

      setSaved(true);
    } catch (reason: unknown) {
      const { status, message: errorMessage } = getUpdateError(reason);
      const isStale = status === 409 && /sale changed since it was loaded/i.test(
        reason instanceof Error ? reason.message : '',
      );
      const message = isStale
        ? 'This sale changed after you opened it. Reload the sale before making another edit.'
        : errorMessage;
      setStaleConflict(isStale);
      setError(message);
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
      <div className="sale-edit-page mx-auto max-w-5xl space-y-4">
        <PageHeader title={`Edit sale — ${sale.saleNumber}`} />
        <div role="alert" className="sale-edit-notice sale-edit-error">
          Voided sales cannot be edited.
        </div>
        <Link to={`/sales/${sale.id}`} className="btn-secondary btn-sm">Back to invoice</Link>
      </div>
    );
  }

  if (saved) {
    return (
      <div className="sale-edit-page mx-auto max-w-5xl space-y-4">
        <PageHeader title={`Edit sale — ${sale.saleNumber}`} />
        <div className="sale-edit-notice sale-edit-success" role="status" aria-live="polite">
          <span>
            <strong className="block">Sale updated successfully</strong>
            <span className="mt-0.5 block text-xs">Your changes have been saved to the invoice.</span>
          </span>
          <Link to={`/sales/${sale.id}`} className="btn-secondary btn-sm">View invoice</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="sale-edit-page mx-auto max-w-5xl space-y-4">
      <PageHeader
        title={`Edit sale — ${sale.saleNumber}`}
        subtitle="Update student details and sale items."
        actions={<Link to={`/sales/${sale.id}`} className="btn-secondary btn-sm">Back to invoice</Link>}
      />

      <form onSubmit={submit} aria-busy={saving} className="sale-edit-form card space-y-4 p-3 sm:p-4">
        {error && (
          <div role="alert" className="sale-edit-notice sale-edit-error">
            <span className="min-w-0 flex-1">{error}</span>
            {staleConflict && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => window.location.reload()}>
                Reload sale
              </button>
            )}
          </div>
        )}

        {saving && (
          <div className="sale-edit-saving" role="status" aria-live="polite">
            <span className="sale-edit-spinner" aria-hidden="true" />
            Updating sale…
          </div>
        )}

        <fieldset disabled={saving || staleConflict} className="sale-edit-fields space-y-3">
        <section className="sale-edit-section space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Student details</h2>
            <p className="mt-1 text-xs text-slate-500">These values update the Student record for all related sales.</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sale-edit-student-number" className="form-label">Student number</label>
              <input id="sale-edit-student-number" className="form-input" value={studentNumber} onChange={(e) => { setStudentNumber(e.target.value); clearError(); }} />
            </div>
            <div>
              <label htmlFor="sale-edit-barcode" className="form-label">Barcode</label>
              <input id="sale-edit-barcode" className="form-input" value={barcode} onChange={(e) => { setBarcode(e.target.value); clearError(); }} placeholder="Optional" />
            </div>
            <div>
              <label htmlFor="sale-edit-full-name" className="form-label">Full name</label>
              <input id="sale-edit-full-name" className="form-input" value={fullName} onChange={(e) => { setFullName(e.target.value); clearError(); }} placeholder="Optional" />
            </div>
          </div>
        </section>

        <section className="sale-edit-section space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Sale items</h2>
              <p className="mt-1 text-xs text-slate-500">Adjust quantities and selling prices for the current invoice.</p>
            </div>
            <button type="button" onClick={addLine} className="btn-secondary btn-sm">Add item</button>
          </div>

          {addItemMessage && <p className="sale-edit-item-message" role="status" aria-live="polite">{addItemMessage}</p>}

          {lines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">No items selected.</div>
          ) : (
            <div className="space-y-3">
              {lines.map((line, index) => {
                const option = itemMap.get(line.itemId) ?? items.find((item) => item.id === line.itemId);
                const available = option?.inventory?.quantity ?? 0;

                return (
                  <div key={`${line.itemId}-${index}`} className="sale-edit-line grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.8fr)_minmax(5rem,0.65fr)_minmax(7rem,0.85fr)_auto]">
                    <div>
                      <label htmlFor={`sale-edit-item-${index}`} className="form-label">Item</label>
                      <select
                        id={`sale-edit-item-${index}`}
                        className="form-input"
                        value={line.itemId}
                        onChange={(e) => { adjustLine(index, { itemId: e.target.value, unitPrice: itemMap.get(e.target.value)?.sellingPrice ?? '0' }); clearError(); }}
                      >
                        <option value="">Select item</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>{item.nameEn} · {item.sku}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor={`sale-edit-quantity-${index}`} className="form-label">Qty</label>
                      <input
                        id={`sale-edit-quantity-${index}`}
                        className="form-input"
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => { adjustLine(index, { quantity: Number(e.target.value || 0) }); clearError(); }}
                      />
                    </div>

                    <div>
                      <label htmlFor={`sale-edit-price-${index}`} className="form-label">Unit price</label>
                      <input
                        id={`sale-edit-price-${index}`}
                        className="form-input"
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) => { adjustLine(index, { unitPrice: e.target.value }); clearError(); }}
                      />
                    </div>

                    <div className="sale-edit-line-actions">
                      <div className="text-xs text-slate-500">
                        {option ? `Stock: ${available}` : '—'}
                      </div>
                      <button type="button" className="btn-danger btn-sm sale-edit-remove" onClick={() => { removeLine(index); clearError(); }}>
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="sale-edit-section grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="sale-edit-packing" className="form-label">Packing charge</label>
            <input
              id="sale-edit-packing"
              type="number"
              min={0}
              step="0.01"
              className="form-input"
              value={packingCharge}
              disabled={!sale.student.company.packingChargeEnabled}
              onChange={(e) => { setPackingCharge(e.target.value); clearError(); }}
            />
            {!sale.student.company.packingChargeEnabled && (
              <p className="form-hint">Packing charges are disabled for this company.</p>
            )}
          </div>
          <div>
            <label htmlFor="sale-edit-notes" className="form-label">Notes</label>
            <textarea id="sale-edit-notes" className="form-input min-h-20" value={notes} onChange={(e) => { setNotes(e.target.value); clearError(); }} />
          </div>
        </section>

        <section className="sale-edit-summary">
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
        </fieldset>

        <div className="sale-edit-actions flex justify-end gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => navigate(`/sales/${sale.id}`)} disabled={saving}>Cancel</button>
          <button type="submit" className="btn-primary btn-sm" disabled={saving || staleConflict}>
            {saving ? 'Updating sale…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
