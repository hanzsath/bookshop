import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createViewerApiBoundary,
  isViewerApiRequestAllowed,
  viewerCompanyPermissionAllowed,
  viewerGlobalPermissionAllowed,
} from '../src/middleware/viewer-access.js';
import { projectViewerCompany } from '../src/modules/companies/viewer-company-projection.js';
import { projectViewerStudent } from '../src/modules/students/viewer-student-projection.js';
import { checkAnyLegacyCompanyPermission } from '../src/middleware/authorize.js';

const saleId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const studentId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('Viewer APIs permit only company-scoped Sales/Students reads and active company lookup', () => {
  assert.equal(isViewerApiRequestAllowed('GET', '/sales'), true);
  assert.equal(isViewerApiRequestAllowed('GET', `/sales/${saleId}`), true);
  assert.equal(isViewerApiRequestAllowed('GET', '/students'), true);
  assert.equal(isViewerApiRequestAllowed('GET', `/students/${studentId}`), true);
  assert.equal(isViewerApiRequestAllowed('GET', '/companies', { filter: 'active' }), true);
  assert.equal(isViewerApiRequestAllowed('GET', '/search', { q: '0007', companyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }), true);
});

test('Viewer API allowlist rejects writes, PDFs, exports, unrelated modules and unfiltered company access', () => {
  const denied = [
    ['POST', '/sales'], ['PATCH', `/sales/${saleId}`], ['POST', `/sales/${saleId}/void`],
    ['GET', `/sales/${saleId}/pdf`], ['GET', `/sales/${saleId}/edit-items`],
    ['POST', '/students'], ['PATCH', `/students/${studentId}`], ['DELETE', `/students/${studentId}`],
    ['GET', '/companies'], ['GET', '/companies', { filter: 'inactive' }],
    ['GET', '/search'], ['GET', '/search', { q: '0007', companyId: 'not-a-company' }],
    ['POST', '/search', { q: '0007', companyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }],
    ['GET', '/stock'], ['GET', '/items'], ['GET', '/reports'], ['GET', '/exports'],
    ['GET', '/other-invoices'], ['GET', '/alerts/low-stock'], ['GET', '/search'],
  ] as const;
  for (const [method, path, query] of denied) {
    assert.equal(isViewerApiRequestAllowed(method, path, query), false, `${method} ${path}`);
  }
});

test('Viewer permission ceiling preserves only company-scoped student view', () => {
  assert.equal(viewerCompanyPermissionAllowed('students:view'), true);
  for (const key of ['students:edit', 'sales:create', 'sales:edit', 'sales:void', 'items:view']) {
    assert.equal(viewerCompanyPermissionAllowed(key), false, key);
  }
  for (const key of ['items:view', 'other-invoices:view', 'reports:view', 'exports:create', 'users:manage']) {
    assert.equal(viewerGlobalPermissionAllowed(key), false, key);
  }
});

test('legacy company permission resolution cannot turn Viewer grants into write access', async () => {
  const fakeMembershipGrant = async () => [{ effect: 'grant' }];
  assert.equal(await checkAnyLegacyCompanyPermission('viewer-id', 'viewer', 'sales:create', fakeMembershipGrant), false);
  assert.equal(await checkAnyLegacyCompanyPermission('viewer-id', 'viewer', 'students:edit', fakeMembershipGrant), false);
});

test('Viewer API boundary denies direct unauthorized URLs and passes allowed reads', () => {
  const authenticateAs = (role: string) => (req: any, _res: any, next: () => void) => {
    req.user = { id: 'viewer-id', username: 'viewer', displayName: 'Viewer', role };
    next();
  };
  function run(role: string, method: string, path: string, query: Record<string, unknown> = {}) {
    let nextCalled = false;
    let statusCode = 200;
    let body: unknown;
    const req = { method, path, query } as any;
    const res = {
      status(code: number) { statusCode = code; return this; },
      json(value: unknown) { body = value; return this; },
    } as any;
    createViewerApiBoundary(authenticateAs(role))(req, res, () => { nextCalled = true; });
    return { nextCalled, statusCode, body };
  }

  assert.deepEqual(run('viewer', 'GET', '/sales'), { nextCalled: true, statusCode: 200, body: undefined });
  assert.deepEqual(run('viewer', 'GET', '/reports'), {
    nextCalled: false,
    statusCode: 403,
    body: { error: 'Viewer access is limited to read-only Sales and Students access' },
  });
  assert.deepEqual(run('viewer', 'POST', '/students'), {
    nextCalled: false,
    statusCode: 403,
    body: { error: 'Viewer access is limited to read-only Sales and Students access' },
  });
  assert.deepEqual(run('admin', 'GET', '/reports'), { nextCalled: true, statusCode: 200, body: undefined });
});

test('Viewer company selector receives only the company identity and read-only capability projection', () => {
  const companyData = {
    id: 'company-id', code: 'A1', name: 'Alpha 1', isActive: true,
    permissions: ['students:view'], packingCharge: '999.00', notes: 'private note',
  };
  const company = projectViewerCompany(companyData);
  assert.deepEqual(company, {
    id: 'company-id', code: 'A1', name: 'Alpha 1', isActive: true,
    permissions: ['students:view'],
  });
});

test('Viewer student detail projection keeps displayed history while excluding nested inventory and item pricing', () => {
  const studentData = {
    id: 'student-id', studentNumber: '0007', barcode: null, fullName: 'Synthetic Student',
    phone: null, email: null, address: null, notes: null, createdAt: '2026-01-01T00:00:00.000Z',
    company: { name: 'Alpha 1', code: 'A1', id: 'company-id' },
    privateField: 'omit',
    sales: [{
      id: 'sale-id', saleNumber: 'A1-00001', status: 'completed', createdAt: '2026-01-02T00:00:00.000Z',
      subtotal: '100.00', packingCharge: '0.00', grandTotal: '100.00', creator: { passwordHash: 'omit' },
      items: [{ quantity: 2, item: { nameEn: 'Notebook', costPrice: '10.00', sellingPrice: '50.00', inventory: { quantity: 3 } } }],
    }],
  };
  const projected = projectViewerStudent(studentData);
  assert.deepEqual(projected, {
    id: 'student-id', studentNumber: '0007', barcode: null, fullName: 'Synthetic Student',
    phone: null, email: null, address: null, notes: null, createdAt: '2026-01-01T00:00:00.000Z',
    company: { name: 'Alpha 1', code: 'A1' },
    sales: [{
      id: 'sale-id', saleNumber: 'A1-00001', status: 'completed', createdAt: '2026-01-02T00:00:00.000Z',
      subtotal: '100.00', packingCharge: '0.00', grandTotal: '100.00',
      items: [{ quantity: 2, item: { nameEn: 'Notebook' } }],
    }],
  });
});
