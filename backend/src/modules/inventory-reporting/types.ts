export const REPORT_TIMEZONE = 'Asia/Colombo' as const;
export const REPORT_SCHEMA_VERSION = '1.0' as const;
export const ADDITION_EVENT_LIMIT = 20_000;
export const COMPANY_CODES = ['ALPHA1', 'ALPHA2', 'OMEGA1', 'OMEGA2', 'SIRIYO'] as const;

export type DataStatus = 'reconciled' | 'warning' | 'unreconciled' | 'incomplete';
export type StockStatus = 'MISSING_INVENTORY' | 'NEGATIVE_STOCK' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';

export interface ItemRow {
  id: string; sku: string; nameEn: string; nameSi: string; isActive: boolean;
  costPrice: string | null; inventoryExists: boolean; quantity: number | null; threshold: number | null;
}
export interface CompanyRow { id: string; code: string | null; name: string; isActive: boolean }
export interface MovementRow { itemId: string; reason: string; quantity: number; positiveQuantity: number; negativeQuantity: number; count: number; referenceKind: 'student' | 'other' | 'unmatched' | 'ambiguous' | 'none' }
export interface InvoiceRow { itemId: string; companyCode: string | null; quantity: number; invoiceType: 'student' | 'other' }
export interface AdditionRow { id: string; itemId: string; reason: string; quantity: number; createdAt: string; actorDisplay: string | null }
export interface AlertRow { itemId: string; unresolvedCount: number }

export interface SnapshotData {
  snapshotAt: string;
  items: ItemRow[];
  companies: CompanyRow[];
  movements: MovementRow[];
  invoices: InvoiceRow[];
  additions: AdditionRow[];
  additionEventCount: number;
  alerts: AlertRow[];
}
export interface ReportMetadata {
  schemaVersion: typeof REPORT_SCHEMA_VERSION; snapshotId: string; snapshotAt: string;
  generatedAt: string; reportDate: string; timezone: typeof REPORT_TIMEZONE;
  itemScope: 'all'; period: { type: 'current' | 'all_time'; start: null; endExclusive: null };
  reconciliationStatus: DataStatus; dataQualityWarnings: string[];
}

export class ReportError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}
