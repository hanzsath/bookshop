import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import PageHeader from '../components/ui/PageHeader';
import Badge from '../components/ui/Badge';
import './StudentsPages.css';

interface SaleHistoryItem {
  id: string;
  saleNumber: string;
  status: string;
  createdAt: string;
  items: Array<{ quantity: number; item: { nameEn: string } }>;
  subtotal: string;
  packingCharge: string;
  grandTotal: string;
}

interface StudentDetail {
  id: string;
  studentNumber: string;
  barcode: string | null;
  fullName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  createdAt: string;
  company: { name: string; code: string };
  sales: SaleHistoryItem[];
}

const money = (value: string | number) => {
  const amount = Number(value || 0);
  return `Rs. ${amount.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export default function StudentDetailPage() {
  const { id } = useParams();
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    let ignore = false;

    async function load() {
      try {
        const data = await api.get<StudentDetail>(`/students/${id}`);
        if (!ignore) setStudent(data);
      } catch (reason: unknown) {
        const message = reason instanceof Error ? reason.message : 'Unable to load the student.';
        if (!ignore) setError(message);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    void load();
    return () => {
      ignore = true;
    };
  }, [id]);

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading student details…</div>;
  }

  if (error || !student) {
    return (
      <div className="student-detail-page mx-auto max-w-4xl p-5">
        <Link to="/students" className="text-sm text-brand-600 hover:underline">Back to students</Link>
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || 'Student not found.'}</div>
      </div>
    );
  }

  return (
    <div className="student-detail-page mx-auto max-w-6xl space-y-5">
      <PageHeader
        title={student.fullName || student.studentNumber}
        subtitle={`Student record for ${student.company.name}`}
      />

      <div className="flex items-center justify-between gap-2">
        <Link to="/students" className="btn-secondary">Back to students</Link>
      </div>

      <section className="card p-5 sm:p-6">
        <div className="student-detail-fields grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Student number</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900">{student.studentNumber}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Barcode</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900">{student.barcode || '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Full name</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{student.fullName || '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Phone</p>
            <p className="mt-1 text-slate-700">{student.phone || '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Email</p>
            <p className="mt-1 text-slate-700">{student.email || '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Company</p>
            <p className="mt-1 text-slate-700">{student.company.name} ({student.company.code})</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Address</p>
            <p className="mt-1 text-slate-700">{student.address || '—'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-400">Student creation date</p>
            <p className="mt-1 text-slate-700">{new Date(student.createdAt).toLocaleDateString('en-LK')}</p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs uppercase tracking-wide text-slate-400">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{student.notes || '—'}</p>
          </div>
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Bill history</h2>
        </div>

        {student.sales.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No sales found for this student.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base student-sales-history-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Items</th>
                  <th>Subtotal</th>
                  <th>Packing</th>
                  <th>Total</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {student.sales.map((sale) => (
                  <tr key={sale.id}>
                    <td className="font-mono text-slate-700">{sale.saleNumber}</td>
                    <td className="text-slate-600">{new Date(sale.createdAt).toLocaleDateString('en-LK')}</td>
                    <td>
                      <Badge tone={sale.status.toLowerCase() === 'void' ? 'danger' : 'success'} className="student-status">
                        {sale.status}
                      </Badge>
                    </td>
                    <td className="text-slate-600">{sale.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                    <td className="text-slate-600">{money(sale.subtotal)}</td>
                    <td className="text-slate-600">{money(sale.packingCharge)}</td>
                    <td className="font-semibold text-slate-900">{money(sale.grandTotal)}</td>
                    <td className="text-right">
                      <Link to={`/sales/${sale.id}`} className="btn-secondary btn-sm">View Invoice</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
