import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  defaultStudentMode,
  resolveStudentModeForCompany,
} from '../src/lib/sale-student-mode.ts';

test('fresh eligible sale defaults to New Student while users without permission use Existing Student', () => {
  assert.equal(defaultStudentMode(true), 'new');
  assert.equal(defaultStudentMode(false), 'existing');
  assert.equal(resolveStudentModeForCompany({
    currentMode: 'existing',
    companyId: 'company-a',
    previousCompanyId: null,
    canRegisterStudent: true,
    previouslyCouldRegisterStudent: false,
  }), 'new');
});

test('same-company updates preserve an intentional tab choice; company changes initialize a fresh choice', () => {
  assert.equal(resolveStudentModeForCompany({
    currentMode: 'existing',
    companyId: 'company-a',
    previousCompanyId: 'company-a',
    canRegisterStudent: true,
    previouslyCouldRegisterStudent: true,
  }), 'existing');
  assert.equal(resolveStudentModeForCompany({
    currentMode: 'existing',
    companyId: 'company-b',
    previousCompanyId: 'company-a',
    canRegisterStudent: true,
    previouslyCouldRegisterStudent: true,
  }), 'new');
  assert.equal(resolveStudentModeForCompany({
    currentMode: 'new',
    companyId: 'company-a',
    previousCompanyId: 'company-a',
    canRegisterStudent: false,
    previouslyCouldRegisterStudent: true,
  }), 'existing');
});

test('successful-sale reset restores New Student and tab clicks do not clear entered student details', async () => {
  const page = await readFile(new URL('../src/pages/NewSalePage.tsx', import.meta.url), 'utf8');
  const resetStart = page.indexOf('function resetForm()');
  const resetEnd = page.indexOf('async function refreshItemsAfterConflict()', resetStart);
  const reset = page.slice(resetStart, resetEnd);
  assert.match(reset, /setMode\(defaultStudentMode\(canRegisterStudent\)\)/);
  assert.match(page, /setMode\(studentMode\)/);
  assert.doesNotMatch(page.slice(page.indexOf("onClick={() => {\n                    setMode(studentMode);"), page.indexOf("onClick={() => {\n                    setMode(studentMode);") + 180), /setNewStudent|setExistingSelected/);
});

test('item cards use subtle interaction feedback, keep selection and focus visible, and avoid repeated motion', async () => {
  const css = await readFile(new URL('../src/pages/NewSalePage.css', import.meta.url), 'utf8');
  assert.match(css, /\.sale-item-card:hover:not\(:disabled\)/);
  assert.match(css, /\.sale-item-card:focus-visible:not\(:disabled\)/);
  assert.match(css, /\.sale-item-selected\s*\{[^}]*box-shadow:\s*inset/s);
  assert.doesNotMatch(css, /sale-card-border-travel|sale-panel-in|sale-quantity-in/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\.sale-selected-quantity\s*\{\s*animation:\s*none/);
});
