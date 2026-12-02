import { calculateReports } from '../../src/modules/inventory-reporting/calculations.js';
import type { SnapshotData } from '../../src/modules/inventory-reporting/types.js';
import type { PdfBranding } from '../../src/modules/inventory-reporting/pdf/shared.js';

const movement = (itemId: string, reason: string, quantity: number, referenceKind: SnapshotData['movements'][number]['referenceKind']) => ({
  itemId, reason, quantity, positiveQuantity: Math.max(0, quantity), negativeQuantity: Math.min(0, quantity), count: 1, referenceKind,
});
export const syntheticPdfData: SnapshotData = {
  snapshotAt: '2026-11-30T16:30:00.000Z',
  items: [
    { id: 'preview-1', sku: '001', nameEn: 'Exercise Book — ruled, hard cover, extra-long synthetic item name for layout testing', nameSi: '', isActive: true, costPrice: '125.50', inventoryExists: true, quantity: 12, threshold: 10 },
    { id: 'preview-2', sku: '002', nameEn: 'ගණිත පොත — කෘතිම පරීක්ෂණය', nameSi: 'ගණිත පොත', isActive: false, costPrice: null, inventoryExists: true, quantity: -2, threshold: 5 },
    { id: 'preview-3', sku: '003', nameEn: 'Zero cost sample', nameSi: '', isActive: true, costPrice: '0.00', inventoryExists: true, quantity: 0, threshold: 10 },
    { id: 'preview-4', sku: '004', nameEn: 'Missing inventory sample', nameSi: '', isActive: true, costPrice: '1.00', inventoryExists: false, quantity: null, threshold: null },
  ],
  companies: ['ALPHA1', 'ALPHA2', 'OMEGA1', 'OMEGA2', 'SIRIYO'].map((code) => ({ id: `synthetic-${code}`, code, name: code, isActive: true })),
  movements: [
    movement('preview-1', 'opening_stock', 10, 'none'), movement('preview-1', 'purchase', 5, 'none'), movement('preview-1', 'sale', -2, 'student'), movement('preview-1', 'sale', -1, 'other'),
    movement('preview-2', 'purchase', 1, 'none'), movement('preview-2', 'sale', -2, 'student'), movement('preview-2', 'adjustment', -1, 'none'),
    movement('preview-3', 'opening_stock', 2, 'none'), movement('preview-3', 'sale', -2, 'student'),
    movement('preview-4', 'purchase', 4, 'none'),
  ],
  invoices: [
    { itemId: 'preview-1', companyCode: 'ALPHA1', quantity: 1, invoiceType: 'student' },
    { itemId: 'preview-1', companyCode: 'EXTRA', quantity: 1, invoiceType: 'student' },
    { itemId: 'preview-1', companyCode: null, quantity: 1, invoiceType: 'other' },
    { itemId: 'preview-2', companyCode: 'OMEGA1', quantity: 2, invoiceType: 'student' },
    { itemId: 'preview-3', companyCode: 'ALPHA2', quantity: 2, invoiceType: 'student' },
  ],
  additions: [
    { id: 'event-1', itemId: 'preview-1', reason: 'opening_stock', quantity: 10, createdAt: '2026-11-29T18:29:59.000Z', actorDisplay: null },
    { id: 'event-2', itemId: 'preview-1', reason: 'purchase', quantity: 5, createdAt: '2026-11-29T18:30:00.000Z', actorDisplay: 'Synthetic Manager' },
    { id: 'event-3', itemId: 'preview-2', reason: 'purchase', quantity: 1, createdAt: '2026-11-30T05:00:00.000Z', actorDisplay: null },
    { id: 'event-4', itemId: 'preview-3', reason: 'opening_stock', quantity: 2, createdAt: '2026-11-30T07:00:00.000Z', actorDisplay: 'Synthetic Manager' },
    { id: 'event-5', itemId: 'preview-4', reason: 'purchase', quantity: 4, createdAt: '2026-11-30T08:00:00.000Z', actorDisplay: null },
  ],
  additionEventCount: 5,
  alerts: [{ itemId: 'preview-2', unresolvedCount: 1 }, { itemId: 'preview-3', unresolvedCount: 1 }],
};

export const syntheticPdfReports = calculateReports(syntheticPdfData, {
  schemaVersion: '1.0', snapshotId: 'SYNTHETIC-R3-PREVIEW-001', snapshotAt: syntheticPdfData.snapshotAt,
  generatedAt: '2026-11-30T16:30:01.000Z', reportDate: '2026-11-30',
});

export const syntheticBranding: PdfBranding = { name: 'Synthetic Bookshop', tagline: null, address: null, phone: null, email: null, logo: null };
