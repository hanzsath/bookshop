import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import authRoutes from './modules/auth/routes.js';
import companyRoutes from './modules/companies/routes.js';
import studentRoutes from './modules/students/routes.js';
import itemRoutes from './modules/items/routes.js';
import stockRoutes from './modules/stock/routes.js';
import saleRoutes from './modules/sales/routes.js';
import userRoutes from './modules/users/routes.js';
import employeeRoutes from './modules/employees/routes.js';
import salaryRoutes from './modules/salaries/routes.js';
import attendanceRoutes from './modules/attendance/routes.js';
import reportRoutes from './modules/reports/routes.js';
import auditRoutes from './modules/audit/routes.js';
import settingRoutes from './modules/settings/routes.js';
import searchRoutes from './modules/search/routes.js';
import alertRoutes from './modules/alerts/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/salaries', salaryRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use(errorHandler);
