import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import EmptyState from '../components/ui/EmptyState';
import StatCard from '../components/ui/StatCard';
import { useToast } from '../components/ui/Toast';
import { IconBox, IconDownload, IconBuilding } from '../components/icons';
import { api } from '../lib/api';
import { buildItemSalesSummaryQuery, formatItemColumnLabel, type ItemSalesPreset } from './item-sales-summary-model';
import '../styles/ItemSalesSummaryPage.css';

interface SummaryItem { id: string; sku: string; nameEn: string; nameSi: string; quantity: number }
interface SummaryCompany { id: string; name: string; code: string }
interface SummaryRow { companyId: string; companyName: string; companyCode: string; quantities: Record<string, number>; total: number }
interface SummaryResponse {
  title: string;
  period: { preset: ItemSalesPreset; label: string; from: string | null; to: string | null; timezone: 'Asia/Colombo' };
  companies: SummaryCompany[];
  items: SummaryItem[];
  rows: SummaryRow[];
  totals: { companyCount: number; itemCount: number; grandTotal: number };
  generatedAt: string;
}

const PRESETS: Array<{ id: ItemSalesPreset; label: string }> = [
  { id: 'all_time', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'this_month', label: 'This Month' },
  { id: 'custom', label: 'Custom Date Range' },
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
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export default function ItemSalesSummaryPage() {
  const toast = useToast();
  const [preset, setPreset] = useState<ItemSalesPreset>('all_time');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [companySearch, setCompanySearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [report, setReport] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const requestId = useRef(0);

  const query = useMemo(() => buildItemSalesSummaryQuery({ preset, from, to, companySearch, itemSearch }), [preset, from, to, companySearch, itemSearch]);

  useEffect(() => {
    const id = ++requestId.current;
    if (!query) {
      setReport(null);
      setLoading(false);
      setError(preset === 'custom' ? 'Choose a valid start and end date.' : null);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      api.get<SummaryResponse>(`/reports/item-sales-summary?${query}`)
        .then((result) => { if (id === requestId.current) setReport(result); })
        .catch((failure: unknown) => {
          if (id === requestId.current) {
            setReport(null);
            setError(failure instanceof Error ? failure.message : 'Unable to load the report.');
          }
        })
        .finally(() => { if (id === requestId.current) setLoading(false); });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, preset, refreshTick]);

  async function exportFormat(format: 'xlsx' | 'pdf') {
    if (!query || exporting) return;
    setExporting(format);
    try {
      await downloadReport(`/reports/item-sales-summary/export.${format}?${query}`, `item-sales-summary.${format}`);
      toast.success(`${format === 'pdf' ? 'PDF' : 'Excel'} report downloaded.`);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : 'Report download failed.');
    } finally {
      setExporting(null);
    }
  }

  const duplicateCompanyNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const company of report?.companies ?? []) counts.set(company.name, (counts.get(company.name) ?? 0) + 1);
    return counts;
  }, [report?.companies]);

  const generatedLabel = report ? new Intl.DateTimeFormat('en-LK', {
    timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(report.generatedAt)) : '';

  return (
    <div className="item-sales-summary-page space-y-5">
      <PageHeader
        title="Item Sales Summary"
        subtitle="Net quantities from completed Sales, grouped by company and item. Other Invoices are excluded."
        actions={<>
          <Button variant="ghost" size="sm" disabled={loading} onClick={() => setRefreshTick((tick) => tick + 1)}>Refresh</Button>
          <Button variant="secondary" size="sm" disabled={!query || loading || !report || Boolean(exporting)} onClick={() => void exportFormat('xlsx')}>
            <IconDownload size={15} /> {exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}
          </Button>
          <Button size="sm" disabled={!query || loading || !report || Boolean(exporting)} onClick={() => void exportFormat('pdf')}>
            <IconDownload size={15} /> {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}
          </Button>
        </>}
      />

      <section className="item-summary-filters" aria-label="Item sales report filters">
        <label className="item-summary-filter">
          <span>Date range</span>
          <select className="form-input" value={preset} onChange={(event) => setPreset(event.target.value as ItemSalesPreset)}>
            {PRESETS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
          </select>
        </label>
        {preset === 'custom' && <>
          <Input label="From" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <Input label="To" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
        </>}
        <Input label="Search company" type="search" value={companySearch} onChange={(event) => setCompanySearch(event.target.value)} placeholder="Company name" />
        <Input label="Search item" type="search" value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="Name or SKU" />
      </section>

      {error && <div className="item-summary-error" role="alert">{error}</div>}

      {report && <>
        <div className="item-summary-stats">
          <StatCard label="Companies" value={report.totals.companyCount.toLocaleString()} icon={<IconBuilding size={17} />} />
          <StatCard label="Items" value={report.totals.itemCount.toLocaleString()} icon={<IconBox size={17} />} tone="emerald" />
          <StatCard label="Total units sold" value={report.totals.grandTotal.toLocaleString()} icon={<IconDownload size={17} />} tone="amber" />
        </div>

        <section className="item-summary-table-card" aria-label="Company by item quantity matrix" aria-busy={loading}>
          <div className="item-summary-table-meta">
            <div><strong>{report.period.label}</strong>{report.period.from && <span> · {report.period.from} to {report.period.to}</span>}</div>
            <span>Generated {generatedLabel} · Exports recalculate current data</span>
          </div>
          {loading && <div className="item-summary-loading" role="status">Updating summary…</div>}
          {report.companies.length === 0 || report.items.length === 0 ? (
            <EmptyState title="No matching companies or items" description="Try a different search or date range." />
          ) : (
            <div className="item-summary-table-scroll" tabIndex={0} aria-label="Scrollable item sales summary table">
              <table className="item-summary-table">
                <caption className="sr-only">Quantity of completed sales by company and item</caption>
                <thead><tr>
                  <th scope="col" className="item-summary-company">Company</th>
                  {report.items.map((item) => <th scope="col" key={item.id} title={formatItemColumnLabel(item)}>{formatItemColumnLabel(item)}</th>)}
                  <th scope="col" className="item-summary-total">Total</th>
                </tr></thead>
                <tbody>
                  {report.rows.map((row) => {
                    const duplicate = (duplicateCompanyNames.get(row.companyName) ?? 0) > 1;
                    return <tr key={row.companyId}>
                      <th scope="row" className="item-summary-company"><span>{row.companyName}</span><small>{duplicate ? row.companyCode : ''}</small></th>
                      {report.items.map((item) => <td key={item.id}>{(row.quantities[item.id] ?? 0).toLocaleString()}</td>)}
                      <td className="item-summary-total">{row.total.toLocaleString()}</td>
                    </tr>;
                  })}
                </tbody>
                <tfoot><tr>
                  <th scope="row" className="item-summary-company">Total</th>
                  {report.items.map((item) => <td key={item.id}>{item.quantity.toLocaleString()}</td>)}
                  <td className="item-summary-total">{report.totals.grandTotal.toLocaleString()}</td>
                </tr></tfoot>
              </table>
            </div>
          )}
        </section>
      </>}

      {loading && !report && <div className="item-summary-first-load" role="status">Loading item sales summary…</div>}
      {!loading && !error && !report && <EmptyState title="No summary available" description="Choose valid filters to load the report." />}
    </div>
  );
}
