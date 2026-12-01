import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { createCsrfOriginProtection } from './middleware/csrf-origin.js';
import { requestTargetLimit } from './lib/query-bounds.js';
import authRoutes from './modules/auth/routes.js';
import companyRoutes from './modules/companies/routes.js';
import studentRoutes from './modules/students/routes.js';
import itemRoutes from './modules/items/routes.js';
import otherInvoiceRoutes from './modules/other-invoices/routes.js';
import stockRoutes from './modules/stock/routes.js';
import saleRoutes from './modules/sales/routes.js';
import userRoutes from './modules/users/routes.js';
import permissionRoutes from './modules/permissions/routes.js';
import employeeRoutes from './modules/employees/routes.js';
import salaryRoutes from './modules/salaries/routes.js';
import attendanceRoutes from './modules/attendance/routes.js';
import reportRoutes from './modules/reports/routes.js';
import exportRoutes from './modules/exports/routes.js';
import auditRoutes from './modules/audit/routes.js';
import settingRoutes from './modules/settings/routes.js';
import searchRoutes from './modules/search/routes.js';
import alertRoutes from './modules/alerts/routes.js';
import automationRoutes from './modules/automation/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';
import maintenanceRoutes from './modules/maintenance/routes.js';
import { createMaintenanceModeMiddleware } from './middleware/maintenance-mode.js';
import { prisma } from './config/database.js';
import { viewerApiBoundary } from './middleware/viewer-access.js';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', requestTargetLimit());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', createCsrfOriginProtection(env.CORS_ORIGIN));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
// Public status and superadmin recovery controls must remain reachable while
// the global business API is gated.
app.use('/api/maintenance', maintenanceRoutes);
app.use(createMaintenanceModeMiddleware((args) => prisma.appSetting.findUnique(args)));
// Restrict Viewer sessions to read-only Sales/Students APIs after auth and
// maintenance gates, while leaving auth, maintenance and bearer automation APIs intact.
app.use('/api', viewerApiBoundary);
app.use('/api/companies', companyRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/other-invoices', otherInvoiceRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/salaries', salaryRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/automation', automationRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(errorHandler);
