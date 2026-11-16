import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { CompanyProvider } from './lib/company';
import { hasPermission } from './lib/permissions';
import type { Permission } from './lib/permissions';
import { ToastProvider } from './components/ui/Toast';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import AlertsPage from './pages/AlertsPage';
import CompaniesPage from './pages/CompaniesPage';
import StudentsPage from './pages/StudentsPage';
import StudentCreatePage from './pages/StudentCreatePage';
import StudentDetailPage from './pages/StudentDetailPage';
import ItemsPage from './pages/ItemsPage';
import StockPage from './pages/StockPage';
import SalesPage from './pages/SalesPage';
import NewSalePage from './pages/NewSalePage';
import SaleEditPage from './pages/SaleEditPage';
import BillPage from './pages/BillPage';
import UsersPage from './pages/UsersPage';
import PermissionsPage from './pages/PermissionsPage';
import EmployeesPage from './pages/EmployeesPage';
import ReportsPage from './pages/ReportsPage';
import AuditPage from './pages/AuditPage';
import SettingsPage from './pages/SettingsPage';
import SalariesPage from './pages/SalariesPage';
import AttendancePage from './pages/AttendancePage';

const OtherInvoicesPage = lazy(() => import('./pages/OtherInvoicesPage'));
const OtherInvoiceCreatePage = lazy(() => import('./pages/OtherInvoiceCreatePage'));
const OtherInvoiceDetailPage = lazy(() => import('./pages/OtherInvoiceDetailPage'));
const ExportsPage = lazy(() => import('./pages/ExportsPage'));

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <CompanyProvider>{children}</CompanyProvider>;
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'superadmin' && user?.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function SuperadminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== 'superadmin') return <Navigate to="/" replace />;
  return <>{children}</>;
}

function PermissionOnly({
  permission,
  children,
}: {
  permission: Permission;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (!hasPermission(user, permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <Protected>
                <Layout />
              </Protected>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/companies" element={<CompaniesPage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/students/new" element={<StudentCreatePage />} />
            <Route path="/students/:id" element={<StudentDetailPage />} />
            <Route
              path="/items"
              element={
                <AdminOnly>
                  <ItemsPage />
                </AdminOnly>
              }
            />
            <Route path="/stock" element={<StockPage />} />
            <Route path="/sales" element={<SalesPage />} />
            <Route path="/sales/new" element={<NewSalePage />} />
            <Route path="/sales/:id/edit" element={<SaleEditPage />} />
            <Route path="/sales/:id" element={<BillPage />} />
            <Route
              path="/other-invoices"
              element={
                <PermissionOnly permission="other-invoices:view">
                  <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading invoices...</div>}>
                    <OtherInvoicesPage />
                  </Suspense>
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/new"
              element={
                <PermissionOnly permission="other-invoices:create">
                  <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading invoice editor...</div>}>
                    <OtherInvoiceCreatePage />
                  </Suspense>
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/:id/edit"
              element={
                <PermissionOnly permission="other-invoices:create">
                  <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading invoice editor...</div>}>
                    <OtherInvoiceCreatePage />
                  </Suspense>
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/:id"
              element={
                <PermissionOnly permission="other-invoices:view">
                  <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading invoice...</div>}>
                    <OtherInvoiceDetailPage />
                  </Suspense>
                </PermissionOnly>
              }
            />
            <Route
              path="/reports"
              element={
                <AdminOnly>
                  <ReportsPage />
                </AdminOnly>
              }
            />
            <Route
              path="/exports"
              element={
                <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading exports...</div>}>
                  <ExportsPage />
                </Suspense>
              }
            />

            <Route
              path="/employees"
              element={
                <AdminOnly>
                  <EmployeesPage />
                </AdminOnly>
              }
            />
            <Route
              path="/salaries"
              element={
                <AdminOnly>
                  <SalariesPage />
                </AdminOnly>
              }
            />

            <Route
              path="/attendance"
              element={
                <AdminOnly>
                  <AttendancePage />
                </AdminOnly>
              }
            />
            <Route
              path="/audit"
              element={
                <AdminOnly>
                  <AuditPage />
                </AdminOnly>
              }
            />
            <Route
              path="/settings"
              element={
                <AdminOnly>
                  <SettingsPage />
                </AdminOnly>
              }
            />
            <Route
              path="/users"
              element={
                <SuperadminOnly>
                  <UsersPage />
                </SuperadminOnly>
              }
            />
            <Route
              path="/permissions"
              element={
                <AdminOnly>
                  <PermissionsPage />
                </AdminOnly>
              }
            />
          </Route>
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
