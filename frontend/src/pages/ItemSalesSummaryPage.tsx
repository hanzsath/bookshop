import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import EmptyState from '../components/ui/EmptyState';
import { useToast } from '../components/ui/Toast';
import { IconDownload, IconBuilding, IconBox } from '../components/icons';
import { api } from '../lib/api';
import { buildItemSalesSummaryQuery, formatItemColumnLabel, type ItemSalesPreset, type SummaryItemOption } from './item-sales-summary-model';
import '../styles/ItemSalesSummaryPage.css';

interface SummaryCompany { id: string; name: string; code: string; quantity: number }
interface SummaryItem extends SummaryItemOption { quantity: number; quantities: Record<string, number>; total: number }
interface SummaryResponse {
  title: string;
  period: { preset: ItemSalesPreset; label: string; from: string | null; to: string | null; timezone: 'Asia/Colombo' };
  companies: SummaryCompany[];
  items: SummaryItem[];
  totals: { companyCount: number; itemCount: number; grandTotal: number };
  generatedAt: string;
}

const PRESETS: Array<{ id: ItemSalesPreset; label: string }> = [
  { id: 'all_time', label: 'All Time' }, { id: 'today', label: 'Today' },
  { id: 'this_month', label: 'This Month' }, { id: 'custom', label: 'Custom Date Range' },
];

async function downloadReport(url: string, fallback: string) {
  const response = await fetch(`/api${url}`, { credentials: 'include' });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'The report download failed.');
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

const quantityLabel = (quantity: number) => quantity === 0 ? '—' : quantity.toLocaleString();

export default function ItemSalesSummaryPage() {
  const toast = useToast();
  const [preset, setPreset] = useState<ItemSalesPreset>('all_time');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [companyIds, setCompanyIds] = useState<string[] | null>(null);
  const [companySearch, setCompanySearch] = useState('');
  const [companyOptions, setCompanyOptions] = useState<SummaryCompany[]>([]);
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [report, setReport] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const requestId = useRef(0);

  const query = useMemo(() => buildItemSalesSummaryQuery({ preset, from, to, companyIds, itemSearch }), [preset, from, to, companyIds, itemSearch]);
  const visibleCompanies = useMemo(() => {
    const search = companySearch.trim().toLocaleLowerCase();
    return companyOptions.filter((company) => !search || company.name.toLocaleLowerCase().includes(search) || company.code.toLocaleLowerCase().includes(search));
  }, [companyOptions, companySearch]);
  const selectedCount = companyIds === null ? companyOptions.length : companyIds.length;

  useEffect(() => {
    const id = ++requestId.current;
    const controller = new AbortController();
    if (!query) {
      setReport(null); setLoading(false);
      setError(preset === 'custom' ? 'Choose a valid start and end date.' : null);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoading(true); setError(null);
      api.get<SummaryResponse>(`/reports/item-sales-summary?${query}`, { signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted || id !== requestId.current) return;
          setReport(result);
          if (companyIds === null) setCompanyOptions(result.companies);
        })
        .catch((failure: unknown) => {
          if (controller.signal.aborted) return;
          if (id === requestId.current) { setReport(null); setError(failure instanceof Error ? failure.message : 'Unable to load the report.'); }
        })
        .finally(() => { if (!controller.signal.aborted && id === requestId.current) setLoading(false); });
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, preset, refreshTick, companyIds]);

  async function exportFormat(format: 'xlsx' | 'pdf') {
    if (!query || exporting) return;
    setExporting(format);
    try {
      await downloadReport(`/reports/item-sales-summary/export.${format}?${query}`, `item-sales-summary.${format}`);
      toast.success(`${format === 'pdf' ? 'PDF' : 'Excel'} report downloaded.`);
    } catch (failure) { toast.error(failure instanceof Error ? failure.message : 'Report download failed.'); }
    finally { setExporting(null); }
  }

  function setCompanySelected(id: string, selected: boolean) {
    const current = companyIds === null ? companyOptions.map((company) => company.id) : companyIds;
    const next = selected ? [...new Set([...current, id])] : current.filter((companyId) => companyId !== id);
    setCompanyIds(next);
  }
  function resetFilters() { setPreset('all_time'); setFrom(''); setTo(''); setCompanyIds(null); setCompanySearch(''); setItemSearch(''); }

  const generatedLabel = report ? new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(report.generatedAt)) : '';

  return <div className="item-sales-summary-page space-y-4">
    <PageHeader title="Item Sales Summary" subtitle="Compare item sales quantities across companies." actions={<>
      <Button variant="ghost" size="sm" disabled={loading} onClick={() => setRefreshTick((tick) => tick + 1)}>Refresh</Button>
      <Button variant="secondary" size="sm" disabled={!query || loading || !report || Boolean(exporting)} onClick={() => void exportFormat('xlsx')}><IconDownload size={15} /> {exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}</Button>
      <Button size="sm" disabled={!query || loading || !report || Boolean(exporting)} onClick={() => void exportFormat('pdf')}><IconDownload size={15} /> {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}</Button>
    </>} />

    <section className="item-summary-filters" aria-label="Item sales report filters">
      <label className="item-summary-control"><span>Date range</span><select className="form-input" value={preset} onChange={(event) => setPreset(event.target.value as ItemSalesPreset)}>{PRESETS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></label>
      {preset === 'custom' && <><Input label="From" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /><Input label="To" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></>}
      <div className="item-summary-control item-summary-company-picker">
        <span id="summary-company-label">Companies</span>
        <button type="button" className="item-summary-picker-trigger" aria-haspopup="dialog" aria-expanded={companyMenuOpen} aria-labelledby="summary-company-label" onClick={() => setCompanyMenuOpen((open) => !open)}>
          {companyIds === null ? 'All Companies' : `${selectedCount} selected`} <span aria-hidden="true">▾</span>
        </button>
        {companyMenuOpen && <div className="item-summary-picker-menu" role="dialog" aria-label="Select companies">
          <Input label="Find company" type="search" value={companySearch} onChange={(event) => setCompanySearch(event.target.value)} placeholder="Company name" />
          <div className="item-summary-picker-actions"><button type="button" onClick={() => setCompanyIds(null)}>Select All</button><button type="button" onClick={() => setCompanyIds([])}>Clear All</button></div>
          <div className="item-summary-company-options">{visibleCompanies.map((company) => {
            const checked = companyIds === null || companyIds.includes(company.id);
            return <label key={company.id}><input type="checkbox" checked={checked} onChange={(event) => setCompanySelected(company.id, event.target.checked)} /><span>{company.name}</span></label>;
          })}{visibleCompanies.length === 0 && <small>No companies match.</small>}</div>
        </div>}
      </div>
      <Input label="Search item" type="search" value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="SKU or English item name" />
      <button className="item-summary-reset" type="button" onClick={resetFilters}>Reset filters</button>
    </section>

    {error && <div className="item-summary-error" role="alert">{error}</div>}
    {report && <>
      <section className="item-summary-stats" aria-label="Filtered report totals">
        <div className="item-summary-stat"><span className="item-summary-stat-icon"><IconBuilding size={16} /></span><span><small>Companies</small><strong>{report.totals.companyCount.toLocaleString()}</strong></span></div>
        <div className="item-summary-stat"><span className="item-summary-stat-icon item-summary-stat-blue"><IconBox size={16} /></span><span><small>Items</small><strong>{report.totals.itemCount.toLocaleString()}</strong></span></div>
        <div className="item-summary-stat"><span className="item-summary-stat-icon item-summary-stat-green"><IconDownload size={16} /></span><span><small>Total Units Sold</small><strong>{report.totals.grandTotal.toLocaleString()}</strong></span></div>
      </section>
      <section className="item-summary-table-card" aria-label="Item by company sales quantities" aria-busy={loading}>
        <div className="item-summary-table-meta"><div><strong>{report.period.label}</strong>{report.period.from && <span> · {report.period.from} to {report.period.to}</span>}<span> · {report.items.length.toLocaleString()} items</span></div><span>Generated {generatedLabel} · Exports recalculate current data</span></div>
        {loading && <div className="item-summary-loading" role="status">Updating summary…</div>}
        {report.companies.length === 0 || report.items.length === 0 ? <EmptyState title="No matching companies or items" description="Try a different search or date range." /> : <div className="item-summary-table-scroll" tabIndex={0} aria-label="Scrollable item sales summary table">
          <table className="item-summary-table"><caption className="sr-only">Item quantities sold across authorized companies</caption>
            <thead><tr><th scope="col" className="item-summary-sku">SKU</th><th scope="col" className="item-summary-name">Item Name</th>{report.companies.map((company) => <th scope="col" key={company.id} title={company.name}>{company.name}</th>)}<th scope="col" className="item-summary-total">Total</th></tr></thead>
            <tbody>{report.items.map((item, index) => <tr key={item.id} className={index % 2 ? 'is-alternate' : undefined}>
              <td className="item-summary-sku">{item.sku || '—'}</td><th scope="row" className="item-summary-name" title={formatItemColumnLabel(item)}>{formatItemColumnLabel(item)}</th>
              {report.companies.map((company) => { const quantity = item.quantities[company.id] ?? 0; return <td key={company.id} className={quantity === 0 ? 'is-zero' : undefined}>{quantityLabel(quantity)}</td>; })}
              <td className="item-summary-total">{quantityLabel(item.total)}</td>
            </tr>)}</tbody>
            <tfoot><tr><th scope="row" className="item-summary-sku"></th><th className="item-summary-name">TOTAL</th>{report.companies.map((company) => <td key={company.id}>{company.quantity.toLocaleString()}</td>)}<td className="item-summary-total">{report.totals.grandTotal.toLocaleString()}</td></tr></tfoot>
          </table>
        </div>}
        <div className="item-summary-record-count">{report.items.length.toLocaleString()} item rows · quantities from completed sales</div>
      </section>
    </>}
    {loading && !report && <div className="item-summary-first-load" role="status">Loading item sales summary…</div>}
    {!loading && !error && !report && <EmptyState title="No summary available" description="Choose valid filters to load the report." />}
  </div>;
}
