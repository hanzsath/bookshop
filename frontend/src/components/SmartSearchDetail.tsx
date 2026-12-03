import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatExactLkr } from '../lib/smart-search-ui';
import { IconChevronRight, IconX } from './icons';
import './SmartSearchDetail.css';

export type SmartDetailSelection = { type: 'sale' | 'student'; id: string };
type Person = { username: string; displayName: string } | null;
type Company = { id: string; code: string; name: string };
type StudentIdentity = { id: string; studentNumber: string; barcode: string | null; fullName: string };
interface SaleDetail {
  type: 'sale'; id: string; saleNumber: string; company: Company; status: string;
  student: StudentIdentity & { isActive: boolean; createdAt: string; company: Company };
  amounts: { subtotal: string; packingCharge: string; grandTotal: string };
  createdBy: Person; createdAt: string; completedAt: string | null; voidedAt: string | null;
  voidedBy: Person; voidReason: string | null;
  items: { records: Array<{ id: string; sku: string; quantity: number; unitPrice: string; lineTotal: string; currentItemName: string | null }>; hasMore: boolean; page: number; limit: number };
  activity: { records: Array<{ id: string; type: string; description: string; createdAt: string; actor: Person }>; hasMore: boolean; page: number; limit: number };
}
interface StudentDetail {
  type: 'student'; id: string; student: StudentIdentity; company: Company; isActive: boolean; registeredAt: string;
  sales: { records: Array<{ id: string; saleNumber: string; status: string; grandTotal: string; createdBy: Person; createdAt: string }>; hasMore: boolean; page: number; limit: number };
}
type Detail = SaleDetail | StudentDetail;
export function formatColomboDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-LK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo' }).format(new Date(value));
}

export default function SmartSearchDetail({ selection, role, onBack }: { selection: SmartDetailSelection; role: string; onBack: () => void }) {
  const [detailState, setDetailState] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [copyMessage, setCopyMessage] = useState('');
  const [moreLoading, setMoreLoading] = useState(false);
  const requestId = useRef(0);
  const moreController = useRef<AbortController | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const detail = detailState?.id === selection.id && detailState.type === selection.type ? detailState : null;

  useEffect(() => { if (detail) titleRef.current?.focus(); }, [detail?.id]);

  useEffect(() => {
    const id = ++requestId.current;
    const controller = new AbortController();
    moreController.current?.abort();
    setDetailState(null); setError(''); setLoading(true); setMoreLoading(false); setCopyMessage('');
    const path = selection.type === 'sale' ? `/search/smart/sales/${encodeURIComponent(selection.id)}` : `/search/smart/students/${encodeURIComponent(selection.id)}`;
    void api.get<Detail>(path, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted && requestId.current === id && role === 'superadmin') setDetailState(result);
    }).catch((failure: { status?: number }) => {
      if (controller.signal.aborted || requestId.current !== id) return;
      if (failure.status === 401) setError('Your session expired. Sign in again to continue.');
      else if (failure.status === 403 || role !== 'superadmin') setError('Your account is no longer authorized to view this record.');
      else if (failure.status === 404) setError('This record no longer exists or is unavailable.');
      else setError('Record details are temporarily unavailable. Check your connection and try again.');
    }).finally(() => { if (!controller.signal.aborted && requestId.current === id) setLoading(false); });
    return () => { controller.abort(); moreController.current?.abort(); requestId.current++; };
  }, [selection.id, selection.type, role]);

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopyMessage(`${label} copied.`); }
    catch { setCopyMessage('Clipboard access is unavailable.'); }
  }

  async function loadMore(section: 'items' | 'activity' | 'sales') {
    if (!detail || moreLoading || role !== 'superadmin') return;
    const request = requestId.current;
    moreController.current?.abort();
    const controller = new AbortController();
    moreController.current = controller;
    setMoreLoading(true);
    const page = detail.type === 'student' ? detail.sales.page + 1 : detail[section as 'items' | 'activity'].page + 1;
    const params = new URLSearchParams();
    if (detail.type === 'student') { params.set('page', String(page)); params.set('limit', String(detail.sales.limit)); }
    else {
      params.set('itemPage', String(section === 'items' ? page : detail.items.page)); params.set('itemLimit', String(detail.items.limit));
      params.set('activityPage', String(section === 'activity' ? page : detail.activity.page)); params.set('activityLimit', String(detail.activity.limit));
    }
    const path = `/search/smart/${detail.type === 'sale' ? 'sales' : 'students'}/${encodeURIComponent(detail.id)}?${params}`;
    try {
      const next = await api.get<Detail>(path, { signal: controller.signal });
      if (requestId.current !== request || role !== 'superadmin' || next.type !== detail.type) return;
      setDetailState((current) => {
        if (!current || current.type !== next.type) return current;
        if (current.type === 'student' && next.type === 'student') return { ...next, sales: { ...next.sales, records: [...current.sales.records, ...next.sales.records] } };
        if (current.type === 'sale' && next.type === 'sale') return {
          ...next,
          items: { ...next.items, records: section === 'items' ? [...current.items.records, ...next.items.records] : current.items.records },
          activity: { ...next.activity, records: section === 'activity' ? [...current.activity.records, ...next.activity.records] : current.activity.records },
        };
        return current;
      });
    } catch (failure) {
      if (requestId.current === request) {
        const status = (failure as { status?: number }).status;
        if (status === 401 || status === 403) { setDetailState(null); setError(status === 401 ? 'Your session expired. Sign in again to continue.' : 'Your account is no longer authorized to view this record.'); }
        else setError('More record details are temporarily unavailable.');
      }
    } finally { if (requestId.current === request) setMoreLoading(false); if (moreController.current === controller) moreController.current = null; }
  }

  return <section className="smart-detail" aria-label="Read-only record details">
    <header className="smart-detail-header">
      <button type="button" className="smart-detail-back" onClick={onBack}><span aria-hidden="true">‹</span> Back to results</button>
      <button type="button" className="smart-detail-close" aria-label="Back to search results" onClick={onBack}><IconX size={16} /></button>
    </header>
    {loading && <div className="smart-detail-state" role="status">Loading record details…</div>}
    {!loading && error && <div className="smart-detail-state smart-detail-error" role="alert">{error}</div>}
    {!loading && detail?.type === 'sale' && <>
      <div className="smart-detail-title"><div><span className="smart-detail-eyebrow">Sale · {detail.status}</span><h2 ref={titleRef} tabIndex={-1}>{detail.saleNumber}</h2><p>{detail.company.name} ({detail.company.code})</p></div></div>
      <section className="smart-detail-section smart-detail-financials" aria-label="Sale amounts">
        <div><span>Subtotal</span><strong>{formatExactLkr(detail.amounts.subtotal)}</strong></div>
        <div><span>Packing charge</span><strong>{formatExactLkr(detail.amounts.packingCharge)}</strong></div>
        <div className="smart-detail-total"><span>Grand total</span><strong>{formatExactLkr(detail.amounts.grandTotal)}</strong></div>
      </section>
      <section className="smart-detail-section"><h3>Student and company</h3>
        <dl className="smart-detail-grid"><div><dt>Name</dt><dd>{detail.student.fullName}</dd></div><div><dt>Student number</dt><dd><code>{detail.student.studentNumber}</code></dd></div><div><dt>Barcode</dt><dd><code>{detail.student.barcode || '—'}</code></dd></div><div><dt>Company</dt><dd>{detail.company.name} · {detail.company.code}</dd></div><div><dt>Original creator</dt><dd>{detail.createdBy?.displayName ?? '—'}</dd></div><div><dt>Created</dt><dd>{formatColomboDateTime(detail.createdAt)}</dd></div><div><dt>Completed</dt><dd>{detail.completedAt ? formatColomboDateTime(detail.completedAt) : '—'}</dd></div>{detail.voidedAt && <><div><dt>Voided</dt><dd>{formatColomboDateTime(detail.voidedAt)}</dd></div><div><dt>Voided by</dt><dd>{detail.voidedBy?.displayName ?? '—'}</dd></div><div><dt>Void reason</dt><dd>{detail.voidReason || '—'}</dd></div></>}</dl>
      </section>
      <section className="smart-detail-section"><h3>Purchased items</h3>{detail.items.records.length === 0 ? <p className="smart-detail-muted">No item details are available.</p> : <div className="smart-detail-table-wrap"><table className="smart-detail-table"><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>{detail.items.records.map((item) => <tr key={item.id}><td><strong>{item.currentItemName || item.sku}</strong><small>SKU {item.sku} · current catalog name</small></td><td>{item.quantity}</td><td>{formatExactLkr(item.unitPrice)}</td><td>{formatExactLkr(item.lineTotal)}</td></tr>)}</tbody></table></div>}{detail.items.hasMore && <button className="smart-detail-more" type="button" disabled={moreLoading} onClick={() => void loadMore('items')}>{moreLoading ? 'Loading…' : 'Load more items'}</button>}</section>
      <section className="smart-detail-section"><h3>Record activity</h3>{detail.activity.records.length ? <ol className="smart-detail-activity">{detail.activity.records.map((event) => <li key={event.id}><strong>{event.description}</strong><span>{event.actor?.displayName ?? 'Unknown actor'} · {formatColomboDateTime(event.createdAt)}</span></li>)}</ol> : <p className="smart-detail-muted">No recorded sale activity is available.</p>}{detail.activity.hasMore && <button className="smart-detail-more" type="button" disabled={moreLoading} onClick={() => void loadMore('activity')}>{moreLoading ? 'Loading…' : 'Load more activity'}</button>}</section>
      <div className="smart-detail-actions"><button type="button" onClick={() => void copy(detail.saleNumber, 'Sale number')}>Copy sale number</button><button type="button" onClick={() => void copy(detail.student.barcode ?? '', 'Barcode')} disabled={!detail.student.barcode}>Copy barcode</button><button type="button" onClick={() => void copy(detail.student.studentNumber, 'Student number')}>Copy student number</button><button type="button" onClick={() => void copy(`${detail.saleNumber} · ${detail.student.fullName} · ${detail.company.name} · ${formatExactLkr(detail.amounts.grandTotal)}`, 'Summary')}>Copy summary</button></div>
    </>}
    {!loading && detail?.type === 'student' && <>
      <div className="smart-detail-title"><div><span className="smart-detail-eyebrow">Student · {detail.isActive ? 'Active' : 'Inactive'}</span><h2 ref={titleRef} tabIndex={-1}>{detail.student.fullName}</h2><p>{detail.company.name} ({detail.company.code})</p></div></div>
      <section className="smart-detail-section"><h3>Student and company</h3><dl className="smart-detail-grid"><div><dt>Student number</dt><dd><code>{detail.student.studentNumber}</code></dd></div><div><dt>Barcode</dt><dd><code>{detail.student.barcode || '—'}</code></dd></div><div><dt>Registered</dt><dd>{formatColomboDateTime(detail.registeredAt)}</dd></div><div><dt>Status</dt><dd>{detail.isActive ? 'Active' : 'Inactive'}</dd></div></dl></section>
      <section className="smart-detail-section"><h3>Associated sales</h3>{detail.sales.records.length ? <ul className="smart-detail-sales">{detail.sales.records.map((sale) => <li key={sale.id}><div><strong>{sale.saleNumber}</strong><span>{sale.status} · {sale.createdBy?.displayName ?? '—'} · {formatColomboDateTime(sale.createdAt)}</span></div><b>{formatExactLkr(sale.grandTotal)}</b><IconChevronRight size={15} aria-hidden="true" /></li>)}</ul> : <p className="smart-detail-muted">No associated sales.</p>}{detail.sales.hasMore && <button className="smart-detail-more" type="button" disabled={moreLoading} onClick={() => void loadMore('sales')}>{moreLoading ? 'Loading…' : 'Load more sales'}</button>}</section>
      <div className="smart-detail-actions"><button type="button" onClick={() => void copy(detail.student.barcode ?? '', 'Barcode')} disabled={!detail.student.barcode}>Copy barcode</button><button type="button" onClick={() => void copy(detail.student.studentNumber, 'Student number')}>Copy student number</button><button type="button" onClick={() => void copy(`${detail.student.fullName} · ${detail.company.name} · ${detail.student.studentNumber}`, 'Summary')}>Copy summary</button></div>
    </>}
    <div className="smart-detail-copy-status" role="status" aria-live="polite">{copyMessage}</div>
  </section>;
}
