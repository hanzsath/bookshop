import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { CompanyProvider, useCompany } from './lib/company';
import { hasPermission } from './lib/permissions';
import { isAdminOrSuperadminRole } from './lib/item-sales-summary-access';
import type { Permission } from './lib/permissions';
import { ToastProvider } from './components/ui/Toast';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import MaintenanceBoundary from './components/MaintenanceBoundary';
import { isViewerFrontendPathAllowed } from './components/sidebar-navigation';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));
const CompaniesPage = lazy(() => import('./pages/CompaniesPage'));
const StudentsPage = lazy(() => import('./pages/StudentsPage'));
const StudentCreatePage = lazy(() => import('./pages/StudentCreatePage'));
const StudentDetailPage = lazy(() => import('./pages/StudentDetailPage'));
const ItemsPage = lazy(() => import('./pages/ItemsPage'));
const StockPage = lazy(() => import('./pages/StockPage'));
const SalesPage = lazy(() => import('./pages/SalesPage'));
const NewSalePage = lazy(() => import('./pages/NewSalePage'));
const SaleEditPage = lazy(() => import('./pages/SaleEditPage'));
const BillPage = lazy(() => import('./pages/BillPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const PermissionsPage = lazy(() => import('./pages/PermissionsPage'));
const EmployeesPage = lazy(() => import('./pages/EmployeesPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SalariesPage = lazy(() => import('./pages/SalariesPage'));
const AttendancePage = lazy(() => import('./pages/AttendancePage'));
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

function ViewerRouteBoundary({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (user?.role === 'viewer' && !isViewerFrontendPathAllowed(pathname)) {
    return <Navigate to="/sales" replace />;
  }
  return <>{children}</>;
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
  const { active, companies, loading } = useCompany();
  if (permission === 'sales:create') {
    if (!loading && !companies.some((company) => company.isActive && company.permissions?.includes(permission))) {
      return <Navigate to="/" replace />;
    }
    return <>{children}</>;
  }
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
                <ViewerRouteBoundary>
                  <Layout />
                </ViewerRouteBoundary>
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
                  <OtherInvoicesPage />
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/new"
              element={
                <PermissionOnly permission="other-invoices:create">
                  <OtherInvoiceCreatePage />
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/:id/edit"
              element={
                <PermissionOnly permission="other-invoices:create">
                  <OtherInvoiceCreatePage />
                </PermissionOnly>
              }
            />
            <Route
              path="/other-invoices/:id"
              element={
                <PermissionOnly permission="other-invoices:view">
                  <OtherInvoiceDetailPage />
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
                  <ItemSalesSummaryPage />
                </AdminOnly>
              }
            />
            <Route
              path="/exports"
              element={
                <PermissionOnly permission="exports:create">
                  <ExportsPage />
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
