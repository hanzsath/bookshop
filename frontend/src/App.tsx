import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { CompanyProvider, useCompany } from './lib/company';
import { hasPermission } from './lib/permissions';
import { isAdminOrSuperadminRole } from './lib/item-sales-summary-access';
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
import MaintenanceBoundary from './components/MaintenanceBoundary';

const OtherInvoicesPage = lazy(() => import('./pages/OtherInvoicesPage'));
const OtherInvoiceCreatePage = lazy(() => import('./pages/OtherInvoiceCreatePage'));
const OtherInvoiceDetailPage = lazy(() => import('./pages/OtherInvoiceDetailPage'));
const ExportsPage = lazy(() => import('./pages/ExportsPage'));
const ItemSalesSummaryPage = lazy(() => import('./pages/ItemSalesSummaryPage'));

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <CompanyProvider>{children}</CompanyProvider>;
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!isAdminOrSuperadminRole(user?.role)) {
    return <Navigate to="/" replace />;
  }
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
  if (!hasPermission(user, permission) &&
      !(permission === 'settings:edit' && hasPermission(user, 'other-invoices:settings'))) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function CompanyPermissionOnly({ permission, children }: {
  permission: 'students:edit' | 'sales:create';
  children: React.ReactNode;
}) {
  const { active } = useCompany();
  if (active && !active.permissions?.includes(permission)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <MaintenanceBoundary>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/maintenance" element={<div className="p-8 text-sm text-slate-500" role="status">Checking maintenance status…</div>} />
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
            <Route path="/students/new" element={<CompanyPermissionOnly permission="students:edit"><StudentCreatePage /></CompanyPermissionOnly>} />
            <Route path="/students/:id" element={<StudentDetailPage />} />
            <Route
              path="/items"
              element={
                <PermissionOnly permission="items:edit">
                  <ItemsPage />
                </PermissionOnly>
              }
            />
            <Route path="/stock" element={<StockPage />} />
            <Route path="/sales" element={<SalesPage />} />
            <Route path="/sales/new" element={<CompanyPermissionOnly permission="sales:create"><NewSalePage /></CompanyPermissionOnly>} />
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
                <PermissionOnly permission="reports:view">
                  <ReportsPage />
                </PermissionOnly>
              }
            />
            <Route
              path="/reports/item-sales-summary"
              element={
                <AdminOnly>
                  <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading item summary...</div>}>
                    <ItemSalesSummaryPage />
                  </Suspense>
                </AdminOnly>
              }
            />
            <Route
              path="/exports"
              element={
                <PermissionOnly permission="exports:create">
                <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading exports...</div>}>
                  <ExportsPage />
                </Suspense>
                </PermissionOnly>
              }
            />

            <Route
              path="/employees"
              element={
                <PermissionOnly permission="salaries:enter">
                  <EmployeesPage />
                </PermissionOnly>
              }
            />
            <Route
              path="/salaries"
              element={
                <PermissionOnly permission="salaries:enter">
                  <SalariesPage />
                </PermissionOnly>
              }
            />

            <Route
              path="/attendance"
              element={
                <PermissionOnly permission="salaries:enter">
                  <AttendancePage />
                </PermissionOnly>
              }
            />
            <Route
              path="/audit"
              element={
                <PermissionOnly permission="audit:view">
                  <AuditPage />
                </PermissionOnly>
              }
            />
            <Route
              path="/settings"
              element={
                <PermissionOnly permission="settings:edit">
                  <SettingsPage />
                </PermissionOnly>
              }
            />
            <Route
              path="/users"
              element={
                <PermissionOnly permission="users:manage">
                  <UsersPage />
                </PermissionOnly>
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
      </MaintenanceBoundary>
      </ToastProvider>
    </AuthProvider>
  );
}
