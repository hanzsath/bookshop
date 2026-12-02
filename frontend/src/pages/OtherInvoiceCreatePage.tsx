import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Input from '../components/ui/Input';
import PageHeader from '../components/ui/PageHeader';
import './OtherInvoicesPages.css';
import {
  IconBox,
  IconCheck,
  IconPlus,
  IconSearch,
  IconTrash,
  IconWarning,
} from '../components/icons';
import type {
  OtherInvoiceConfig,
  OtherInvoiceCreateRequest,
  OtherInvoiceCreated,
  OtherInvoiceEditData,
  OtherInvoiceItemOption,
} from '../types/otherInvoice';
import { compareHandOverItemSku } from './hand-over-items-model';
import {
  isOtherInvoiceStockUnavailable,
  OTHER_INVOICE_MAX_ITEM_QUANTITY,
  willOtherInvoiceResultInNegativeStock,
} from './other-invoice-stock';

const MAX_AMOUNT_CENTS = 999999999999n;
interface CartLine {
  item: OtherInvoiceItemOption;
  quantity: string;
  snapshotUnitPrice?: string;
  inventoryRefreshError?: string;
}

function parseCents(value: string): bigint | null {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d{0,2})?$/.test(trimmed)) return null;

  const [whole, fraction = ''] = trimmed.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}

function roundDivide(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

function formatCents(value: bigint): string {
  const whole = (value / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (value % 100n).toString().padStart(2, '0');
  return `Rs. ${whole}.${fraction}`;
}

function localDateValue(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function initialCatalogueView(): 'grid' | 'list' {
  try {
    return window.localStorage.getItem('other-invoice-catalogue-view') === 'list'
      ? 'list'
      : 'grid';
  } catch {
    return 'grid';
  }
}

function apiErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;

  const value = error as {
    message?: unknown;
    status?: unknown;
    body?: {
      error?: unknown;
      message?: unknown;
      issues?: Array<{ message?: unknown }>;
    };
  };

  if (typeof value.body?.error === 'string') {
    const firstIssue = value.body.issues?.find(
      (issue) => typeof issue.message === 'string',
    );
    return firstIssue?.message
      ? `${value.body.error}: ${firstIssue.message}`
      : value.body.error;
  }
  if (typeof value.body?.message === 'string') return value.body.message;
  if (typeof value.message === 'string') return value.message;
  return fallback;
}

function getStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

export default function OtherInvoiceCreatePage() {
  const { id } = useParams();
  return <OtherInvoiceCreatePageContent key={id ?? ''} id={id} />;
}

function OtherInvoiceCreatePageContent({ id }: { id?: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const isEditing = Boolean(id);

  const [customerName, setCustomerName] = useState('');
  const [outletAddress, setOutletAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(localDateValue);
  const [discountPercent, setDiscountPercent] = useState('0.00');
  const [packingCharge, setPackingCharge] = useState('0.00');
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [editRevision, setEditRevision] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(Boolean(id));
  const [editLoadError, setEditLoadError] = useState<string | null>(null);
  const originalQuantitiesRef = useRef<Record<string, number>>({});
  const originalUnitPricesRef = useRef<Record<string, string>>({});

  const [itemQuery, setItemQuery] = useState('');
  const [catalogueView, setCatalogueView] = useState<'grid' | 'list'>(initialCatalogueView);
  const [includeBankDetails, setIncludeBankDetails] = useState(false);
  const [items, setItems] = useState<OtherInvoiceItemOption[]>([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [itemsReloadKey, setItemsReloadKey] = useState(0);
  const refreshCartInventoryRef = useRef(false);
  const [stockRefreshPending, setStockRefreshPending] = useState(false);
  const [stockRefreshError, setStockRefreshError] = useState<string | null>(null);

  const [config, setConfig] = useState<OtherInvoiceConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configReloadKey, setConfigReloadKey] = useState(0);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadConfig() {
      if (isEditing) {
        setConfigLoading(false);
        return;
      }

      setConfigLoading(true);
      setConfigError(null);

      try {
        const result = await api.get<OtherInvoiceConfig>('/other-invoices/config', { signal: controller.signal });
        if (!cancelled) setConfig(result);
      } catch (reason: unknown) {
        if (!cancelled) {
          setConfig(null);
          setConfigError(
            apiErrorMessage(reason, 'Could not load invoice business information.'),
          );
        }
      } finally {
        if (!cancelled) setConfigLoading(false);
      }
    }

    void loadConfig();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [configReloadKey, isEditing]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    if (!id) {
      setEditLoading(false);
      setEditLoadError(null);
      setEditRevision(null);
      setInvoiceNumber('');
      originalQuantitiesRef.current = {};
      originalUnitPricesRef.current = {};
      return () => {
        cancelled = true;
      };
    }

    setEditLoading(true);
    setEditLoadError(null);
    api.get<OtherInvoiceEditData>(`/other-invoices/${encodeURIComponent(id)}/edit`, { signal: controller.signal })
      .then((invoice) => {
        if (cancelled) return;
        setCustomerName(invoice.customerName ?? '');
        setOutletAddress(invoice.outletAddress ?? '');
        setCustomerPhone(invoice.customerPhone ?? '');
        setInvoiceDate(invoice.invoiceDate.slice(0, 10));
        setDiscountPercent(invoice.discountPercent);
        setPackingCharge(invoice.packingCharge);
        setInvoiceNumber(invoice.invoiceNumber);
        setEditRevision(invoice.revision);
        originalQuantitiesRef.current = Object.fromEntries(
          invoice.items.map((line) => [line.itemId, line.quantity]),
        );
        originalUnitPricesRef.current = Object.fromEntries(
          invoice.items.map((line) => [line.itemId, line.unitSellingPrice]),
        );
        setCart(Object.fromEntries(invoice.items.map((line) => [
          line.itemId,
          {
            item: {
              id: line.itemId,
              sku: line.skuSnapshot,
              nameEn: line.nameEnSnapshot,
              nameSi: line.nameSiSnapshot,
              sellingPrice: line.unitSellingPrice,
              marketPrice: null,
              stockQuantity: line.stockQuantity === null
                ? null
                : line.stockQuantity + line.quantity,
            },
            quantity: String(line.quantity),
            snapshotUnitPrice: line.unitSellingPrice,
          } satisfies CartLine,
        ])));
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setEditLoadError(apiErrorMessage(reason, 'Could not load this invoice for editing.'));
        }
      })
      .finally(() => {
        if (!cancelled) setEditLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setItemsLoading(true);
    setItemsError(null);

    const timer = window.setTimeout(async () => {
      const query = itemQuery.trim();
      const suffix = query ? `?q=${encodeURIComponent(query)}` : '';

      try {
        const result = await api.get<OtherInvoiceItemOption[]>(
          `/other-invoices/items${suffix}`,
          { signal: controller.signal },
        );
        if (!cancelled) {
          const reconcileMissingItems = refreshCartInventoryRef.current;
          if (reconcileMissingItems) {
            refreshCartInventoryRef.current = false;
            setStockRefreshPending(false);
            setStockRefreshError(null);
          }
          setItems(result);
          const freshItems = new Map(result.map((item) => [item.id, item]));

          setCart((current) => {
            let changed = false;
            const next: Record<string, CartLine> = {};

            for (const [itemId, line] of Object.entries(current)) {
              const freshItem = freshItems.get(itemId);

              if (freshItem) {
                const originalQuantity = originalQuantitiesRef.current[itemId];
                const refreshedItem = isEditing && originalQuantity !== undefined
                  ? {
                      ...freshItem,
                      sku: line.item.sku,
                      nameEn: line.item.nameEn,
                      nameSi: line.item.nameSi,
                      sellingPrice: line.snapshotUnitPrice ?? freshItem.sellingPrice,
                      stockQuantity: freshItem.stockQuantity === null
                        ? null
                        : freshItem.stockQuantity + originalQuantity,
                    }
                  : freshItem;
                next[itemId] = {
                  ...line,
                  item: refreshedItem,
                  inventoryRefreshError: undefined,
                };
                changed = changed || line.item !== refreshedItem || Boolean(line.inventoryRefreshError);
              } else if (reconcileMissingItems) {
                next[itemId] = {
                  ...line,
                  item: { ...line.item, stockQuantity: null },
                  inventoryRefreshError:
                    'Remove and re-add this item before submitting.',
                };
                changed = true;
              } else {
                next[itemId] = line;
              }
            }

            return changed ? next : current;
          });
        }
      } catch (reason: unknown) {
        if (!cancelled) {
          setItems([]);
          setItemsError(apiErrorMessage(reason, 'Could not load active items.'));
          if (refreshCartInventoryRef.current) {
            setStockRefreshPending(true);
            setStockRefreshError(
              'The selected items could not be refreshed.',
            );
          }
        }
      } finally {
        if (!cancelled) setItemsLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [itemQuery, itemsReloadKey, isEditing]);

  const subtotalCents = useMemo(() => {
    return Object.values(cart).reduce((total, line) => {
      const unitPrice = parseCents(line.snapshotUnitPrice ?? line.item.sellingPrice);
      const quantity = Number(line.quantity);
      if (unitPrice === null || !Number.isSafeInteger(quantity) || quantity < 1) {
        return total;
      }
      return total + unitPrice * BigInt(quantity);
    }, 0n);
  }, [cart]);

  const discountBasisPoints = parseCents(discountPercent);
  const packingCents = parseCents(packingCharge);
  const discountValid =
    discountBasisPoints !== null && discountBasisPoints <= 10000n;
  const packingValid = packingCents !== null;
  const discountAmountCents = discountValid
    ? roundDivide(subtotalCents * discountBasisPoints, 10000n)
    : 0n;
  const safePackingCents = packingValid ? packingCents : 0n;
  const grandTotalCents = subtotalCents - discountAmountCents + safePackingCents;

  const selectedLines = Object.values(cart);
  const willCreateNegativeStock = selectedLines.some((line) =>
    willOtherInvoiceResultInNegativeStock(line.item.stockQuantity, line.quantity),
  );
  const orderedItems = useMemo(() => [...items].sort(compareHandOverItemSku), [items]);
  const bankDetailsConfigured = Boolean(
    config?.bankName?.trim() && config.bankAccountHolderName?.trim() && config.bankAccountNumber?.trim(),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem('other-invoice-catalogue-view', catalogueView);
    } catch {
      // View preference is optional and contains no invoice data.
    }
  }, [catalogueView]);
  const totalQuantity = selectedLines.reduce((total, line) => {
    const quantity = Number(line.quantity);
    return total + (Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0);
  }, 0);

  function addItem(item: OtherInvoiceItemOption) {
    if (isOtherInvoiceStockUnavailable(item.stockQuantity)) return;

    setCart((current) => {
      const line = current[item.id];
      const snapshotUnitPrice = line?.snapshotUnitPrice ?? originalUnitPricesRef.current[item.id];
      const currentValue = line ? Number(line.quantity) : 0;
      const currentQuantity = Number.isInteger(currentValue) ? currentValue : 0;
      if (currentQuantity >= OTHER_INVOICE_MAX_ITEM_QUANTITY) return current;

      return {
        ...current,
        [item.id]: {
          item,
          quantity: String(currentQuantity + 1),
          ...(snapshotUnitPrice
            ? { snapshotUnitPrice }
            : {}),
        },
      };
    });
    setSubmitError(null);
  }

  function changeQuantity(itemId: string, quantity: string) {
    setCart((current) => ({
      ...current,
      [itemId]: { ...current[itemId], quantity },
    }));
    setSubmitError(null);
  }

  function removeItem(itemId: string) {
    setCart((current) => {
      const { [itemId]: _removed, ...rest } = current;
      return rest;
    });
    setSubmitError(null);
  }

  function quantityError(line: CartLine): string | null {
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) return 'Enter a whole quantity of at least 1.';
    if (quantity > OTHER_INVOICE_MAX_ITEM_QUANTITY) return 'Maximum quantity per item is 1,000,000.';
    if (line.inventoryRefreshError) return line.inventoryRefreshError;
    if (isOtherInvoiceStockUnavailable(line.item.stockQuantity)) {
      return 'Remove and re-add this item before submitting.';
    }
    return null;
  }

  function retryStockRefresh() {
    refreshCartInventoryRef.current = true;
    setStockRefreshPending(true);
    setStockRefreshError(null);
    setItemsReloadKey((current) => current + 1);
  }

  async function submitInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    if (
      refreshCartInventoryRef.current ||
      stockRefreshPending ||
      stockRefreshError
    ) {
      setSubmitError('The item catalogue is being refreshed. Please wait before submitting.');
      return;
    }

    if (!isEditing && !config) {
      setSubmitError('Invoice business information is not available. Reload the page and try again.');
      return;
    }

    if (!isEditing && !config?.salesPersonName) {
      setSubmitError('An administrator must configure the salesperson name before creating invoices.');
      return;
    }

    if (!isEditing && includeBankDetails && !bankDetailsConfigured) {
      setSubmitError('Bank details are incomplete. Ask an administrator to configure them, or disable bank details to continue.');
      return;
    }

    if (!invoiceDate) {
      setSubmitError('Select an invoice date.');
      return;
    }

    if (selectedLines.length === 0) {
      setSubmitError('Add at least one item to the invoice.');
      return;
    }

    const invalidLine = selectedLines.find((line) => quantityError(line));
    if (invalidLine) {
      setSubmitError(`${invalidLine.item.nameEn}: ${quantityError(invalidLine)}`);
      return;
    }

    if (!discountValid) {
      setSubmitError('Enter a discount percentage from 0 to 100 with up to 2 decimal places.');
      return;
    }

    if (!packingValid) {
      setSubmitError('Enter a non-negative packing charge with up to 2 decimal places.');
      return;
    }

    if (
      subtotalCents > MAX_AMOUNT_CENTS ||
      discountAmountCents > MAX_AMOUNT_CENTS ||
      packingCents > MAX_AMOUNT_CENTS ||
      grandTotalCents > MAX_AMOUNT_CENTS
    ) {
      setSubmitError('The invoice amount exceeds the supported limit.');
      return;
    }

    const payload: OtherInvoiceCreateRequest = {
      customerName: customerName.trim() || null,
      outletAddress: outletAddress.trim() || null,
      customerPhone: customerPhone.trim() || null,
      invoiceDate,
      discountPercent: Number(discountBasisPoints) / 100,
      packingCharge: Number(packingCents) / 100,
      ...(!isEditing ? { includeBankDetails } : {}),
      items: selectedLines.map((line) => ({
        itemId: line.item.id,
        quantity: Number(line.quantity),
      })),
    };

    if (isEditing && !editRevision) {
      setSubmitError('The invoice edit session is incomplete. Reload the page and try again.');
      return;
    }

    setSubmitting(true);

    try {
      const saved = isEditing
        ? await api.patch<OtherInvoiceCreated>(
            `/other-invoices/${encodeURIComponent(id!)}`,
            { ...payload, expectedRevision: editRevision },
          )
        : await api.post<OtherInvoiceCreated>('/other-invoices', payload);
      toast.success(`Invoice ${saved.invoiceNumber} ${isEditing ? 'updated' : 'created'}.`);
      navigate(`/other-invoices/${saved.id}`);
    } catch (reason: unknown) {
      const message = apiErrorMessage(
        reason,
        'Could not create the invoice. Please try again.',
      );
      const isConflict = getStatus(reason) === 409;
      const displayMessage = isEditing && isConflict
        ? `${message} Reload the invoice before trying again.`
        : isConflict
          ? 'Some invoice details changed while you were working. Review the items and try again.'
          : message;
      setSubmitError(displayMessage);
      toast.error(displayMessage);

      if (isEditing && isConflict) {
        setEditRevision(null);
      } else if (isConflict) {
        retryStockRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const salespersonMissing = !isEditing && Boolean(config && !config.salesPersonName);
  const businessNameMissing = !isEditing && Boolean(config && !config.businessName.trim());
  const canSubmit =
    !submitting &&
    !editLoading &&
    !refreshCartInventoryRef.current &&
    !stockRefreshPending &&
    !stockRefreshError &&
    !configLoading &&
    !businessNameMissing &&
    (!isEditing || Boolean(editRevision)) &&
    (isEditing || !includeBankDetails || bankDetailsConfigured) &&
    Boolean(isEditing || config?.salesPersonName) &&
    selectedLines.length > 0 &&
    selectedLines.every((line) => !quantityError(line));

  return (
    <div className="other-invoice-form-page other-invoice-create-page">
      <PageHeader
        title={isEditing ? `Edit Invoice ${invoiceNumber}` : 'New Others Invoice'}
        subtitle={isEditing
          ? 'Update customer details, quantities, and invoice charges.'
          : 'Enter customer details, select items, and review the invoice total.'}
        actions={(
          <Link to="/other-invoices" className="btn-secondary">
            Back to invoices
          </Link>
        )}
      />

      {salespersonMissing && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          <IconWarning size={18} className="mt-0.5 shrink-0" />
          <p>An administrator must configure the salesperson name in Settings before an invoice can be created.</p>
        </div>
      )}

      {editLoadError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {editLoadError}
        </div>
      )}

      {editLoading && (
        <div className="card p-5 text-sm text-slate-500" role="status">
          Loading invoice for editing...
        </div>
      )}

      {submitError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          <span>{submitError}</span>
          {isEditing && !editRevision && (
            <Button type="button" variant="secondary" size="sm" onClick={() => window.location.reload()}>
              Reload invoice
            </Button>
          )}
        </div>
      )}

      {!editLoading && !editLoadError && <form onSubmit={submitInvoice} aria-busy={submitting} className="other-invoice-create-form">
        <fieldset disabled={submitting} className="other-invoice-create-layout">
            <section className="other-invoice-customer-panel card">
              <div className="other-invoice-customer-heading">
                <h2 className="section-title">Customer information</h2>
                <p>Optional</p>
              </div>
              <div className="other-invoice-customer-fields">
                <Input
                  id="other-invoice-customer-name"
                  label="Customer or outlet name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  maxLength={200}
                  autoComplete="organization"
                  placeholder="Customer or outlet name"
                />
                <Input
                  id="other-invoice-customer-phone"
                  label="Phone number"
                  type="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  maxLength={30}
                  autoComplete="tel"
                  placeholder="Optional contact number"
                />
                <div className="other-invoice-address-field">
                  <label className="form-label" htmlFor="other-outlet-address">Outlet address</label>
                  <textarea
                    id="other-outlet-address"
                    className="form-input other-invoice-address-input"
                    value={outletAddress}
                    onChange={(event) => setOutletAddress(event.target.value)}
                    maxLength={1000}
                    rows={1}
                    placeholder="Optional delivery or outlet address"
                  />
                </div>
                <Input
                  id="other-invoice-date"
                  label="Invoice date"
                  type="date"
                  value={invoiceDate}
                  onChange={(event) => setInvoiceDate(event.target.value)}
                  required
                />
              </div>
            </section>

            <div className="other-invoice-workspace">
            <section className="other-invoice-catalogue-panel card">
              <div className="other-invoice-panel-heading">
                <div>
                  <h2 className="section-title">Item catalogue</h2>
                  <p className="other-invoice-panel-caption">{items.length} active items</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="other-invoice-view-toggle" role="group" aria-label="Catalogue view">
                    <button type="button" aria-pressed={catalogueView === 'grid'} onClick={() => setCatalogueView('grid')}>Grid</button>
                    <button type="button" aria-pressed={catalogueView === 'list'} onClick={() => setCatalogueView('list')}>List</button>
                  </div>
                </div>
              </div>

              <div className="other-invoice-catalogue-content">
                <div className="other-invoice-search-row">
                  <div className="relative min-w-0 flex-1">
                  <IconSearch
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-2.5 text-slate-400"
                  />
                  <Input
                    id="other-invoice-item-search"
                    type="search"
                    value={itemQuery}
                    onChange={(event) => setItemQuery(event.target.value)}
                    className="pl-9"
                    placeholder="Search SKU or item name"
                    aria-label="Search by SKU, Sinhala name or English name"
                  />
                  </div>
                  {itemQuery && <Button type="button" variant="ghost" size="sm" aria-label="Clear item search" onClick={() => setItemQuery('')}>Clear</Button>}
                </div>

                <div className="mt-4" aria-live="polite">
                  {itemsLoading ? (
                    <div className={`other-invoice-catalogue-grid ${catalogueView === 'list' ? 'is-list' : ''}`}>
                      {[0, 1, 2, 3].map((row) => (
                        <div key={row} className="other-invoice-catalogue-skeleton" />
                      ))}
                    </div>
                  ) : itemsError ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
                      <p>{itemsError}</p>
                      <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => setItemsReloadKey((key) => key + 1)}>
                        Retry item search
                      </Button>
                    </div>
                  ) : items.length === 0 ? (
                    <EmptyState
                      icon={<IconSearch size={25} />}
                      title="No matching items"
                      description="Try another item name or SKU."
                    />
                  ) : (
                    <div className={`other-invoice-catalogue-grid ${catalogueView === 'list' ? 'is-list' : ''}`}>
                      {orderedItems.map((item) => {
                        const selected = cart[item.id];
                        const unavailable = isOtherInvoiceStockUnavailable(item.stockQuantity);
                        const atLimit = Boolean(
                          selected && Number(selected.quantity) >= OTHER_INVOICE_MAX_ITEM_QUANTITY,
                        );
                        const sinhalaName = item.nameSi?.trim() || `SKU ${item.sku}`;

                        return (
                          <article key={item.id} className={`other-invoice-item-card ${catalogueView === 'list' ? 'is-list' : ''} ${selected ? 'is-selected' : ''}`}>
                            <div className="other-invoice-catalogue-identity">
                              <span className="other-invoice-sku">{item.sku}</span>
                              <span className="sinhala other-invoice-sinhala-name" title={sinhalaName}>{sinhalaName}</span>
                            </div>
                            <Button
                              type="button"
                              variant={selected ? 'secondary' : 'primary'}
                              size="sm"
                              aria-label={selected ? `Add another ${sinhalaName} (SKU ${item.sku})` : `Add ${sinhalaName} (SKU ${item.sku})`}
                              title={selected ? 'Add one more' : 'Add item'}
                              disabled={unavailable || atLimit}
                              onClick={() => addItem(item)}
                              className="other-invoice-add-button"
                            >
                              {selected ? <IconCheck size={14} /> : <IconPlus size={14} />}
                              {selected ? selected.quantity : 'Add'}
                            </Button>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <div className="other-invoice-billing-panel">
            <section className="other-invoice-items-panel card">
              <div className="other-invoice-panel-heading">
                <div>
                  <h2 className="section-title">Invoice items</h2>
                  <p className="other-invoice-panel-caption">{totalQuantity} units · {selectedLines.length} lines</p>
                </div>
              </div>
              {selectedLines.length === 0 ? (
                <div className="other-invoice-empty-cart">
                  <IconBox size={23} aria-hidden="true" />
                  <div><strong>No items yet</strong><span>Choose items from the catalogue.</span></div>
                </div>
              ) : (
                <>
                  <div className="other-invoice-cart-header" aria-hidden="true">
                    <span>Item</span><span>Qty</span><span>Line total</span><span />
                  </div>
                  <div className="other-invoice-cart-list">
                  {selectedLines.map((line) => {
                    const issue = quantityError(line);
                    const unitCents = parseCents(line.snapshotUnitPrice ?? line.item.sellingPrice) ?? 0n;
                    const quantity = Number(line.quantity);
                    const lineTotal = Number.isSafeInteger(quantity) && quantity > 0
                      ? unitCents * BigInt(quantity)
                      : 0n;
                    const sinhalaName = line.item.nameSi?.trim() || `SKU ${line.item.sku}`;

                    return (
                      <div key={line.item.id} className="other-invoice-cart-row">
                        <div className="other-invoice-cart-identity">
                          <span className="other-invoice-sku">{line.item.sku}</span>
                          <span className="sinhala other-invoice-sinhala-name" title={sinhalaName}>{sinhalaName}</span>
                        </div>
                        <div className="other-invoice-quantity-control">
                          <Button type="button" variant="secondary" size="sm" aria-label={`Decrease quantity for ${sinhalaName}`} onClick={() => {
                            const currentQuantity = Number(line.quantity);
                            changeQuantity(line.item.id, String(Number.isInteger(currentQuantity) ? Math.max(1, currentQuantity - 1) : 1));
                          }}>−</Button>
                          <input
                            id={`quantity-${line.item.id}`}
                            className={`form-input other-invoice-quantity-input tabular-nums ${issue ? 'error' : ''}`}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={OTHER_INVOICE_MAX_ITEM_QUANTITY}
                            step={1}
                            value={line.quantity}
                            aria-label={`Quantity for ${sinhalaName}, SKU ${line.item.sku}`}
                            aria-invalid={Boolean(issue)}
                            onChange={(event) => changeQuantity(line.item.id, event.target.value)}
                          />
                          <Button type="button" variant="secondary" size="sm" aria-label={`Increase quantity for ${sinhalaName}`} disabled={Number(line.quantity) >= OTHER_INVOICE_MAX_ITEM_QUANTITY} onClick={() => {
                            const currentQuantity = Number(line.quantity);
                            changeQuantity(line.item.id, String(Number.isInteger(currentQuantity) ? Math.min(OTHER_INVOICE_MAX_ITEM_QUANTITY, currentQuantity + 1) : 1));
                          }}>+</Button>
                        </div>
                        <p className="other-invoice-line-total tabular-nums">
                          {formatCents(lineTotal)}
                        </p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="other-invoice-remove-button"
                          aria-label={`Remove ${sinhalaName}, SKU ${line.item.sku}`}
                          title="Remove item"
                          onClick={() => removeItem(line.item.id)}
                        >
                          <IconTrash size={15} />
                        </Button>
                        {issue && <p className="other-invoice-line-error" role="alert">{issue}</p>}
                      </div>
                    );
                  })}
                  </div>
                </>
              )}
            </section>
            <section className="other-invoice-summary-panel card">
              <div className="other-invoice-panel-heading">
                <div>
                  <h2 className="section-title">Invoice summary</h2>
                  <p className="other-invoice-panel-caption">{totalQuantity} units across {selectedLines.length} lines</p>
                </div>
                <IconBox size={18} className="text-brand-600" />
              </div>
              <div className="other-invoice-summary-content">
                {willCreateNegativeStock && (
                  <p className="other-invoice-negative-stock-warning" role="status">
                    This invoice will result in negative stock. You can continue creating the invoice.
                  </p>
                )}
                <div className="other-invoice-charge-fields">
                  <Input
                    id="other-invoice-discount"
                    label="Discount (%)"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    inputMode="decimal"
                    value={discountPercent}
                    error={!discountValid ? 'Use 0-100, up to 2 decimal places.' : undefined}
                    onChange={(event) => setDiscountPercent(event.target.value)}
                  />
                  <Input
                    id="other-invoice-packing-charge"
                    label="Packing charge (Rs.)"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={packingCharge}
                    error={!packingValid ? 'Enter a valid amount with up to 2 decimals.' : undefined}
                    onChange={(event) => setPackingCharge(event.target.value)}
                  />
                </div>

                <dl className="other-invoice-totals">
                  <div><dt>Items subtotal</dt><dd>{formatCents(subtotalCents)}</dd></div>
                  <div><dt>Discount ({discountValid ? discountPercent : '0'}%)</dt><dd>− {formatCents(discountAmountCents)}</dd></div>
                  <div><dt>Packing charge</dt><dd>{formatCents(safePackingCents)}</dd></div>
                  <div className="other-invoice-grand-total"><dt>Grand total</dt><dd key={grandTotalCents.toString()}>{formatCents(grandTotalCents)}</dd></div>
                </dl>

                {!isEditing && <details className="other-invoice-business-details">
                  <summary>{config?.businessName || 'Business identity'}</summary>
                  {configLoading ? (
                    <div className="mt-2 space-y-2" aria-label="Loading business identity">
                      <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                    </div>
                  ) : configError ? (
                    <div className="mt-2 text-sm text-red-700" role="alert">
                      <p>{configError}</p>
                      <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => setConfigReloadKey((key) => key + 1)}>
                        Retry
                      </Button>
                    </div>
                  ) : config ? (
                    <dl className="other-invoice-business-info">
                      {config.businessAddress && <div><dt className="text-xs text-slate-500">Address</dt><dd className="break-words text-slate-700">{config.businessAddress}</dd></div>}
                      <div><dt className="text-xs text-slate-500">Salesperson</dt><dd className="text-slate-700">{config.salesPersonName || 'Not configured'}</dd></div>
                      {config.businessEmail && <div><dt className="text-xs text-slate-500">Email</dt><dd className="break-words text-slate-700">{config.businessEmail}</dd></div>}
                      {config.businessPhone && <div><dt className="text-xs text-slate-500">Phone</dt><dd className="text-slate-700">{config.businessPhone}</dd></div>}
                    </dl>
                  ) : null}
                </details>}

                {!isEditing && <section className="other-invoice-options" aria-labelledby="invoice-options-title">
                  <h3 id="invoice-options-title">Invoice options</h3>
                  <label className="other-invoice-bank-checkbox">
                    <input type="checkbox" checked={includeBankDetails} onChange={(event) => setIncludeBankDetails(event.target.checked)} />
                    <span>Include bank details on invoice</span>
                  </label>
                  {includeBankDetails && (configLoading ? (
                    <p className="mt-2 text-xs text-slate-500" role="status">Loading configured bank details…</p>
                  ) : configError ? (
                    <div className="mt-2 text-xs text-red-700" role="alert">
                      <p>{configError}</p>
                      <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => setConfigReloadKey((key) => key + 1)}>Retry configuration</Button>
                    </div>
                  ) : bankDetailsConfigured ? (
                    <dl className="other-invoice-bank-preview mt-3">
                      <div><dt>Bank</dt><dd>{config?.bankName}</dd></div>
                      <div><dt>Account holder</dt><dd>{config?.bankAccountHolderName}</dd></div>
                      <div><dt>Account number</dt><dd>{config?.bankAccountNumber}</dd></div>
                      {config?.bankBranch && <div><dt>Branch</dt><dd>{config.bankBranch}</dd></div>}
                    </dl>
                  ) : (
                    <p className="mt-2 text-xs text-amber-800" role="alert">Bank details are not fully configured. Ask an authorized administrator to configure the bank name, account holder, and account number, or disable this option.</p>
                  ))}
                </section>}

                {businessNameMissing && (
                  <p className="mt-3 text-sm text-amber-800" role="alert">
                    Configure the business name in Settings before creating an Other Invoice.
                  </p>
                )}

                <Button type="submit" className="other-invoice-submit-button" disabled={!canSubmit}>
                  {submitting
                    ? isEditing ? 'Saving invoice...' : 'Creating invoice...'
                    : isEditing ? 'Save changes' : 'Create invoice'}
                </Button>
                <p className="other-invoice-submit-hint">
                  Prices and item quantities are verified when this invoice is saved.
                </p>
              </div>
            </section>
            </div>
            </div>
        </fieldset>
      </form>
      }
    </div>
  );
}
