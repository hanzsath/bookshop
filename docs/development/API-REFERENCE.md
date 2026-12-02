# API reference (source-derived)

The API is mounted under `/api` by `backend/src/app.ts`. Except the health endpoint, login and public maintenance status routes, module routes pass through the authentication boundary; permissions and company scope are enforced per handler. Automation routes use bearer tokens. Exact schemas and response shapes are defined beside each route and Zod validator; this summary intentionally does not invent payloads. Treat source at the target release as authoritative.

| Prefix | Source module | Route families |
|---|---|---|
| `/api/health` | `app.ts` | Health response |
| `/api/auth` | `modules/auth/routes.ts` | `POST /login`, `POST /logout`, `GET /me` |
| `/api/maintenance` | `modules/maintenance/routes.ts` | `GET /status`, `GET /settings`, `PUT /settings` |
| `/api/companies` | `modules/companies/routes.ts` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id` |
| `/api/students` | `modules/students/routes.ts` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id` |
| `/api/items` | `modules/items/routes.ts` | `GET /`, `POST /`, `POST /export/pdf`, `PATCH /:id`, `DELETE /:id` |
| `/api/other-invoices` | `modules/other-invoices/routes.ts` | `GET /config`, `/items`, `/bulk-excel`, `/`, `/:id`, `/:id/edit`, `/:id/pdf`, `/:id/excel`; `POST /`, `POST /:id/void`, `PATCH /:id` |
| `/api/stock` | `modules/stock/routes.ts` | `GET /`, `/additions/report.pdf`, `/movements`; `POST /movements`; `PATCH /:itemId/threshold` |
| `/api/sales` | `modules/sales/routes.ts` | `POST /`, `/with-student`; `GET /`, `/:id/edit-items`, `/:id`, `/:id/pdf`; `PATCH /:id`; `POST /:id/void` |
| `/api/users` | `modules/users/routes.ts` | `GET /`, `POST /`, `PATCH /:id`, `POST /:id/password`, `DELETE /:id` |
| `/api/permissions` | `modules/permissions/routes.ts`, `global-routes.ts` | `GET /`, `/:userId`, `/manageable-users`, `/definitions`, `/roles/:roleName/defaults`, `/users/:userId/assignments`, `/users/:userId/effective`; `PUT /:userId/companies/:companyId`, `/roles/:roleName/defaults/:permissionKey`, `/users/:userId/assignments/:permissionKey`; corresponding assignment/default `DELETE` routes |
| `/api/employees` | `modules/employees/routes.ts` | `GET /`, `/:id`; `POST /`; `PATCH /:id`; `DELETE /:id` |
| `/api/salaries` | `modules/salaries/routes.ts` | `GET /`, `POST /`, `PATCH /:id/status`, `DELETE /:id` |
| `/api/attendance` | `modules/attendance/routes.ts` | `GET /`, `PUT /bulk` |
| `/api/reports` | `modules/reports/routes.ts` | `GET /item-sales-summary`, `/item-sales-summary/export.xlsx`, `/item-sales-summary/export.pdf`, `/overview`, `/overview/drilldown`, `/sales-by-company`, `/profit`, `/items`, `/stock`, `/export/company/:companyId`, `/export/items`, `/export/sales/:companyId`, `/export/sales-by-company/pdf`, `/export/sales-by-company/excel` |
| `/api/exports` | `modules/exports/routes.ts` | `GET /hand-over-items/options`, `/company-sales/options`; `POST /hand-over-items/preview`, `/hand-over-items/download`, `/company-sales/preview`, `/company-sales/student-matrix/preview`, `/company-sales/student-matrix/download`, `/company-sales/download` |
| `/api/audit` | `modules/audit/routes.ts` | `GET /`, `/actions`, `/users` |
| `/api/settings` | `modules/settings/routes.ts`, `logo-routes.ts` | `GET /`, `/file`, `/business`, `/packing`, `/other-invoices`, `/preferences`; `POST /`; `PATCH /business`, `/packing`, `/other-invoices`, `/preferences`; `DELETE /` |
| `/api/search` | `modules/search/routes.ts` | `GET /` |
| `/api/alerts` | `modules/alerts/routes.ts` | `GET /low-stock`, `/history`; `POST /:id/read`, `/read-all` |
| `/api/automation` | `modules/automation/routes.ts` | `GET /stock/daily-report`, `/reports/stock`, `/reports/stock-distribution`, `/reports/stock-additions`, `/reports/stock-valuation`, `/reports/digest` and corresponding PDF routes for stock, stock-distribution, stock-additions and stock-valuation |
| `/api/dashboard` | `modules/dashboard/routes.ts` | `GET /operational`, `/command-center` |

This literal-path inventory was extracted from direct router method declarations in the mounted module source. Health is registered directly in `app.ts`. Middleware-generated routes and any route assembled dynamically may not appear in the table; inspect current source before integration. Parent mount paths above are included in each API path.

For exact validation rules, permission middleware and request/response field definitions, inspect the referenced route file plus its imported rule/schema module. The API inventory is source-derived, not a promise that every endpoint is available to every account. Do not expose internal stack traces or credentials in API examples. No OpenAPI generation script is present in package manifests.
