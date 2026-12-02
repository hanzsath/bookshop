import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const readSource = (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const buttonSource = await readSource('../src/components/ui/Button.tsx');
const inputSource = await readSource('../src/components/ui/Input.tsx');
const stylesSource = await readSource('../src/styles/index.css');
const invoiceSource = await readSource('../src/pages/OtherInvoiceCreatePage.tsx');

test('Button retains its variants, sizes, native type behavior, and forwarded attributes', () => {
  assert.match(buttonSource, /type Variant = 'primary' \| 'secondary' \| 'outline' \| 'danger' \| 'ghost'/);
  assert.match(buttonSource, /type Size = 'sm' \| 'md'/);
  assert.match(buttonSource, /variant = 'primary'/);
  assert.match(buttonSource, /size = 'md'/);
  assert.match(buttonSource, /`btn-\$\{variant\}`/);
  assert.match(buttonSource, /className = '', \.\.\.rest/);
  assert.match(buttonSource, /<button className=\{cls\} \{\.\.\.rest\} \/>/);
  assert.doesNotMatch(buttonSource, /type\s*=\s*['"]button['"]/);
  assert.doesNotMatch(buttonSource, /forwardRef/);
});

test('shared Button variants use semantic colors and keep disabled controls non-interactive', () => {
  assert.match(stylesSource, /\.btn-primary\s*\{[\s\S]*?background:\s*var\(--color-primary\)[\s\S]*?color:\s*var\(--color-primary-foreground\)/);
  assert.match(stylesSource, /\.btn-secondary\s*\{[\s\S]*?background:\s*var\(--color-surface-elevated\)[\s\S]*?border-color:\s*var\(--color-border\)/);
  assert.match(stylesSource, /\.btn-danger\s*\{[\s\S]*?background:\s*var\(--color-danger\)[\s\S]*?color:\s*var\(--color-text-inverse\)/);
  assert.match(stylesSource, /\.btn-ghost:hover:not\(:disabled\)/);
  assert.match(stylesSource, /\.btn-outline:hover:not\(:disabled\)/);
  assert.match(stylesSource, /disabled:cursor-not-allowed disabled:opacity-50/);
});

test('Input forwards required semantics and hides the visual marker from assistive technology', () => {
  assert.match(inputSource, /const isRequired = Boolean\(required && !rest\.disabled && !rest\.readOnly\)/);
  assert.match(inputSource, /required=\{isRequired\}/);
  assert.match(inputSource, /isRequired && <span aria-hidden="true" className="form-required">\*<\/span>/);
  assert.match(inputSource, /ref=\{ref\}/);
  assert.match(inputSource, /\.\.\.rest/);
  assert.match(inputSource, /aria-invalid=\{error \? true : ariaInvalid\}/);
  assert.match(inputSource, /aria-describedby=\{describedBy\}/);
  assert.match(inputSource, /errorId \?\? hintId/);
});

test('existing Other Invoice required date remains custom-validated with native validation enabled', () => {
  const openingForm = invoiceSource.match(/<form onSubmit=\{submitInvoice\}[^>]*>/)?.[0];
  assert.ok(openingForm, 'invoice form is present');
  assert.doesNotMatch(openingForm, /noValidate/);
  assert.match(invoiceSource, /label="Invoice date"[\s\S]*?required/);
  assert.match(invoiceSource, /if \(!invoiceDate\)/);
  assert.match(invoiceSource, /const canSubmit\s*=/);
});

test('shared controls retain focus, error, disabled, read-only, and native checkbox/radio styling', () => {
  assert.match(stylesSource, /\.form-input:focus-visible/);
  assert.match(stylesSource, /\.form-input\.error:focus-visible/);
  assert.match(stylesSource, /\.form-input\[disabled\]/);
  assert.match(stylesSource, /\.form-input\[readonly\]/);
  assert.match(stylesSource, /\.app-main :where\(input\[type='checkbox'\], input\[type='radio'\]\)/);
  assert.match(stylesSource, /@media \(prefers-reduced-motion:\s*reduce\)/);
});
