import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  isBillingCompanyConfirmationCurrent,
  isEligibleBillingCompany,
} from '../src/lib/billing-company-confirmation.ts';

const company = (id, permissions = ['sales:create'], isActive = true) => ({
  id, code: id.toUpperCase(), name: id, isActive,
  packingChargeEnabled: false, packingCharge: '0.00', permissions,
});

test('only active companies with existing sales:create access can be selected', () => {
  assert.equal(isEligibleBillingCompany(company('alpha')), true);
  assert.equal(isEligibleBillingCompany(company('inactive', ['sales:create'], false)), false);
  assert.equal(isEligibleBillingCompany(company('read-only', ['students:view'])), false);
});

test('confirmation is bound to the current user, active company revision, and current access', () => {
  const eligibleCompanies = [company('alpha'), company('beta')];
  const confirmation = { companyId: 'alpha', userId: 'user-1', activeRevision: 4 };
  const base = { confirmation, userId: 'user-1', activeCompanyId: 'alpha', activeRevision: 4, eligibleCompanies };
  assert.equal(isBillingCompanyConfirmationCurrent(base), true);
  assert.equal(isBillingCompanyConfirmationCurrent({ ...base, activeRevision: 5 }), false);
  assert.equal(isBillingCompanyConfirmationCurrent({ ...base, activeCompanyId: 'beta' }), false);
  assert.equal(isBillingCompanyConfirmationCurrent({ ...base, userId: 'user-2' }), false);
  assert.equal(isBillingCompanyConfirmationCurrent({ ...base, eligibleCompanies: [company('beta')] }), false);
  assert.equal(isBillingCompanyConfirmationCurrent({ ...base, confirmation: null }), false);
});

test('New Sale gates billing, confirms explicitly, and protects unfinished company changes', async () => {
  const [page, app, companyContext, modal] = await Promise.all([
    readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/company.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BillingCompanyConfirmationModal.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(page, /isConfirmed && <NewSaleBillingForm \/>/);
  assert.match(page, /open=\{!isConfirmed\}/);
  assert.match(page, /setConfirmation\(\{ companyId: selected\.id, userId: user\.id, activeRevision \}\)/);
  assert.match(page, /setActive\(selected\.id\)/);
  assert.match(page, /registerActiveCompanyChangeGuard/);
  assert.match(page, /This sale has unsaved changes\. Discard them and switch companies\?/);
  assert.match(page, /companyId: active\.id/);
  assert.match(page, /company\.id === active\.id/);
  assert.match(companyContext, /activeRevision/);
  assert.match(companyContext, /for \(const guard of companyChangeGuards\.current\)/);
  assert.match(companyContext, /setActiveId\(id\)/);
  assert.match(app, /permission === 'sales:create'[\s\S]*company\.isActive && company\.permissions\?\.includes\(permission\)/);
  assert.match(modal, /aria-pressed=\{selected\}/);
  assert.match(modal, /Confirmation applies until you leave the New Sale page\./);
  assert.match(modal, /onCancel/);
});

test('confirmation modal reuses accessible dialog and native keyboard-operable company buttons', async () => {
  const [modal, baseModal, styles] = await Promise.all([
    readFile(new URL('../src/components/BillingCompanyConfirmationModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/ui/Modal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BillingCompanyConfirmationModal.css', import.meta.url), 'utf8'),
  ]);
  assert.match(baseModal, /role="dialog"/);
  assert.match(baseModal, /aria-modal="true"/);
  assert.match(baseModal, /event\.key === 'Escape'/);
  assert.match(baseModal, /event\.key !== 'Tab'/);
  assert.match(modal, /<button[\s\S]*?aria-pressed=\{selected\}/);
  assert.match(modal, /data-modal-autofocus/);
  assert.match(styles, /max-width: 520px/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});
