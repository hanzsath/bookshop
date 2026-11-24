import { useEffect, useMemo, useRef, useState } from 'react';
import { hasPermission } from '../lib/permissions';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { IconCheck, IconDownload, IconSearch } from '../components/icons';
import { displayHandOverQuantity, handOverItemName, type HandOverItemOption, type HandOverLanguage } from './hand-over-items-model';
import '../styles/ExportsPage.css';

interface ExportOptions {
  canViewFinance: boolean;
  maxSelectedItems: number;
  items: HandOverItemOption[];
}

interface Preview {
  items: Array<{ id: string; label: string }>;
  rows: Array<{
    id: string;
    studentNumber: string;
    barcode: string | null;
    amountWithPacking: number;
    quantities: Record<string, number>;
  }>;
  totalRow: Array<string | number | null>;
  rowCount: number;
  hasMore: boolean;
}

async function downloadWorkbook(payload: {
  companyId: string;
  selectedItemIds: string[];
  language: HandOverLanguage;
}): Promise<void> {
  const response = await fetch('/api/exports/hand-over-items/download', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Excel export failed (${response.status})`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  const filename = encoded ? decodeURIComponent(encoded) : plain || 'Hand_Over_Items.xlsx';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function money(value: number): string {
  return `Rs. ${value.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ExportsPage() {
  const { user } = useAuth();
  const { companies, active, loading: companyLoading, setActive } = useCompany();
  const toast = useToast();
  const canCreateExport = hasPermission(user, 'exports:create');
  const [items, setItems] = useState<HandOverItemOption[]>([]);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [itemQuery, setItemQuery] = useState('');
  const [language, setLanguage] = useState<HandOverLanguage>('en');
  const [canViewFinance, setCanViewFinance] = useState(false);
  const [maxSelectedItems, setMaxSelectedItems] = useState(250);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState(false);
  const [optionsVersion, setOptionsVersion] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewKey, setPreviewKey] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const requestSequence = useRef(0);
  const previewLock = useRef(false);
  const downloadLock = useRef(false);
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const filteredItems = useMemo(() => {
    const query = itemQuery.trim().toLocaleLowerCase();
    if (!query) return items;
    return items.filter((item) => [item.sku, item.nameEn, item.nameSi || '']
      .some((value) => value.toLocaleLowerCase().includes(query)));
  }, [items, itemQuery]);
  const criteriaKey = JSON.stringify({
    companyId: active?.id || '',
    selectedItemIds: [...selectedItemIds].sort(),
    language,
  });
  const canGenerate = canCreateExport && canViewFinance && Boolean(active) &&
    selectedItemIds.length > 0 && selectedItemIds.length <= maxSelectedItems && !optionsLoading && !optionsError;

  useEffect(() => {
    let cancelled = false;
    setItems([]);
    setSelectedItemIds([]);
    setItemQuery('');
    setPreview(null);
    setPreviewKey('');
    setCanViewFinance(false);
    setOptionsError(false);
    if (!canCreateExport || companyLoading || !active?.id) {
      setOptionsLoading(false);
      return () => { cancelled = true; };
    }
    setOptionsLoading(true);
    api.get<ExportOptions>(`/exports/hand-over-items/options?companyId=${encodeURIComponent(active.id)}`)
      .then((result) => {
        if (cancelled) return;
        setItems(result.items);
        setCanViewFinance(result.canViewFinance);
        setMaxSelectedItems(result.maxSelectedItems);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setOptionsError(true);
        toastRef.current.error(error instanceof Error ? error.message : 'Could not load authorized company items.');
      })
      .finally(() => { if (!cancelled) setOptionsLoading(false); });
    return () => { cancelled = true; };
  }, [active?.id, canCreateExport, companyLoading, optionsVersion]);

  useEffect(() => {
    setPreview(null);
    setPreviewKey('');
    setPreviewError('');
    requestSequence.current += 1;
    previewLock.current = false;
    setPreviewLoading(false);
  }, [criteriaKey]);

  async function loadPreview() {
    if (!active || selectedItemIds.length === 0 || !canViewFinance || previewLock.current || optionsLoading) return;
    previewLock.current = true;
    const sequence = ++requestSequence.current;
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const result = await api.post<Preview>('/exports/hand-over-items/preview', {
        companyId: active.id,
        selectedItemIds,
        language,
      });
      if (sequence !== requestSequence.current) return;
      setPreview(result);
      setPreviewKey(criteriaKey);
    } catch (error: unknown) {
      if (sequence !== requestSequence.current) return;
      const message = error instanceof Error ? error.message : 'Preview could not be generated.';
      setPreviewError(message);
      toast.error(message);
    } finally {
      if (sequence === requestSequence.current) {
        previewLock.current = false;
        setPreviewLoading(false);
      }
    }
  }

  async function exportExcel() {
    if (!active || selectedItemIds.length === 0 || !canViewFinance || downloadLock.current || optionsLoading) return;
    downloadLock.current = true;
    setDownloading(true);
    try {
      await downloadWorkbook({ companyId: active.id, selectedItemIds, language });
      toast.success('Hand Over Items Excel file downloaded.');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Excel export failed. Please try again.');
    } finally {
      downloadLock.current = false;
      setDownloading(false);
    }
  }

  function toggleItem(id: string, checked: boolean) {
    if (checked && !selectedItemIds.includes(id) && selectedItemIds.length >= maxSelectedItems) {
      toast.error(`Select no more than ${maxSelectedItems} items for one report.`);
      return;
    }
    setSelectedItemIds((current) => checked
      ? current.includes(id) ? current : [...current, id]
      : current.filter((selected) => selected !== id));
  }

  const visiblePreview = preview && previewKey === criteriaKey ? preview : null;

  if (!canCreateExport) {
    return (
      <div className="exports-page">
        <PageHeader title="Hand Over Items" subtitle="Prepare student item distribution lists and export to Excel." />
        <section className="exports-panel exports-access-denied">
          <EmptyState icon={<IconDownload size={30} />} title="Administrator access required" description="Only users with export access can prepare hand over item lists." />
        </section>
      </div>
    );
  }

  return (
    <div className="exports-page hand-over-page space-y-4">
      <PageHeader title="Hand Over Items" subtitle="Prepare student item distribution lists and export to Excel." />
      <section className="exports-panel hand-over-controls" aria-label="Hand over report settings">
        <div className="hand-over-control-row">
          <label className="hand-over-field">
            <span>Company</span>
            <select value={active?.id || ''} disabled={companyLoading || companies.length === 0} onChange={(event) => setActive(event.target.value)}>
              <option value="">Select an authorized company</option>
              {companies.map((company) => <option key={company.id} value={company.id}>{company.name} ({company.code})</option>)}
            </select>
          </label>
          <fieldset className="hand-over-language">
            <legend>Item name language</legend>
            <label><input type="radio" name="hand-over-language" checked={language === 'en'} onChange={() => setLanguage('en')} /> English</label>
            <label><input type="radio" name="hand-over-language" checked={language === 'si'} onChange={() => setLanguage('si')} /> Sinhala (සිංහල)</label>
          </fieldset>
        </div>

        {!companyLoading && companies.length === 0 && <p className="hand-over-message">No authorized active companies are available.</p>}
        {active && !canViewFinance && !optionsLoading && !optionsError && <p className="hand-over-message hand-over-message-warning" role="status">Amount with Packing contains financial information. Your account needs finance:view permission to preview or export this report.</p>}

        <div className="hand-over-item-heading">
          <div><h2>Select items</h2><p>Each selected item becomes a quantity column. Up to {maxSelectedItems} per report.</p></div>
          <span className="hand-over-count" aria-live="polite">{selectedItemIds.length} selected</span>
        </div>
        <div className="hand-over-item-tools">
          <label className="exports-search hand-over-search">
            <IconSearch size={16} aria-hidden="true" />
            <input type="search" aria-label="Search items" placeholder={`Search ${language === 'si' ? 'Sinhala' : 'English'} name or SKU`} value={itemQuery} onChange={(event) => setItemQuery(event.target.value)} disabled={optionsLoading || optionsError} />
          </label>
          <button type="button" className="exports-text-button" disabled={optionsLoading || filteredItems.length === 0} onClick={() => {
            const next = [...new Set([...selectedItemIds, ...filteredItems.map((item) => item.id)])];
            if (next.length > maxSelectedItems) {
              toast.error(`Select no more than ${maxSelectedItems} items for one report.`);
              return;
            }
            setSelectedItemIds(next);
          }}>Select All</button>
          <button type="button" className="exports-text-button" disabled={selectedItemIds.length === 0} onClick={() => setSelectedItemIds([])}>Clear All</button>
        </div>

        {optionsLoading ? (
          <div className="exports-inline-state" role="status">Loading item list…</div>
        ) : optionsError ? (
          <div className="exports-inline-state exports-inline-state-error"><span>Items could not be loaded for this company.</span><button type="button" className="exports-text-button" onClick={() => setOptionsVersion((version) => version + 1)}>Try again</button></div>
        ) : !active ? (
          <div className="exports-inline-state">Select a company to load its hand over item list.</div>
        ) : filteredItems.length === 0 ? (
          <div className="exports-inline-state">{items.length ? 'No items match that search.' : 'No active items are available.'}</div>
        ) : (
          <div className="exports-item-list hand-over-item-list" role="group" aria-label="Available items">
            {filteredItems.map((item) => {
              const checked = selectedItemIds.includes(item.id);
              return <label className={`exports-item-option ${checked ? 'is-selected' : ''}`} key={item.id}>
                <input type="checkbox" checked={checked} onChange={(event) => toggleItem(item.id, event.target.checked)} />
                <span className="exports-checkbox-mark">{checked && <IconCheck size={13} />}</span>
                <span className="exports-item-copy"><strong>{handOverItemName(item, language)}</strong><span>SKU {item.sku}</span></span>
              </label>;
            })}
          </div>
        )}

        <div className="hand-over-actions">
          <button type="button" className="exports-secondary-button" onClick={() => void loadPreview()} disabled={!canGenerate || previewLoading || downloading}>
            {previewLoading ? 'Preparing preview…' : 'Preview report'}
          </button>
          <button type="button" className="exports-primary-button" onClick={() => void exportExcel()} disabled={!canGenerate || downloading || previewLoading}>
            <IconDownload size={16} />{downloading ? 'Preparing Excel…' : 'Export Excel'}
          </button>
        </div>
      </section>

      {previewError && <div className="hand-over-message hand-over-message-error" role="alert">{previewError}</div>}
      {visiblePreview && (
        <section className="exports-panel hand-over-preview" aria-labelledby="hand-over-preview-heading">
          <div className="hand-over-preview-heading"><div><h2 id="hand-over-preview-heading">Report preview</h2><p>{active?.name} · {visiblePreview.rowCount.toLocaleString()} students</p></div></div>
          {visiblePreview.rowCount === 0 && <p className="hand-over-preview-note">No completed sales were found for this company.</p>}
          <div className="hand-over-preview-scroll" role="region" aria-label="Hand over items report preview" tabIndex={0}>
            <table className="hand-over-table">
              <thead><tr>
                <th scope="col">Student Number</th><th scope="col">Barcode</th><th scope="col">Amount with Packing</th>
                {visiblePreview.items.map((item) => <th scope="col" key={item.id}>{item.label}</th>)}
              </tr></thead>
              <tbody>
                {visiblePreview.rows.map((row) => <tr key={row.id}>
                  <td>{row.studentNumber}</td><td>{row.barcode || '—'}</td><td className="hand-over-money">{money(row.amountWithPacking)}</td>
                  {visiblePreview.items.map((item) => <td className="hand-over-quantity" key={item.id}>{displayHandOverQuantity(row.quantities[item.id])}</td>)}
                </tr>)}
                <tr className="hand-over-total-row">
                  <td>{visiblePreview.totalRow[0]}</td><td>{visiblePreview.totalRow[1]}</td><td aria-label="No amount total"></td>
                  {visiblePreview.items.map((item, index) => <td className="hand-over-quantity" key={item.id}>{displayHandOverQuantity(Number(visiblePreview.totalRow[index + 3]))}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          {visiblePreview.hasMore && <p className="hand-over-preview-note">Showing the first {visiblePreview.rows.length.toLocaleString()} of {visiblePreview.rowCount.toLocaleString()} students. Export Excel includes every student.</p>}
        </section>
      )}
    </div>
  );
}
