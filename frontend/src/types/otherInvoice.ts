export type Money = string;

export interface OtherInvoiceConfig {
  businessName: string;
  businessAddress: string | null;
  salesPersonName: string | null;
  businessEmail: string | null;
  businessPhone: string | null;
  bankName: string | null;
  bankAccountHolderName: string | null;
  bankAccountNumber: string | null;
  bankBranch: string | null;
}

export interface OtherInvoiceItemOption {
  id: string;
  sku: string;
  nameEn: string;
  nameSi: string | null;
  sellingPrice: Money;
  marketPrice: Money | null;
  stockQuantity: number | null;
  lowStockThreshold?: number | null;
}

export interface OtherInvoiceCreateRequest {
  customerName?: string | null;
  outletAddress?: string | null;
  customerPhone?: string | null;
  invoiceDate: string;
  discountPercent: number;
  packingCharge: number;
  includeBankDetails?: boolean;
  items: Array<{
    itemId: string;
    quantity: number;
  }>;
}

export interface OtherInvoiceListItem {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  invoiceDate: string;
  subtotal: Money;
  discountPercent: Money;
  discountAmount: Money;
  packingCharge: Money;
  grandTotal: Money;
  status: string;
  createdAt: string;
}

export interface OtherInvoiceListResponse {
  items: OtherInvoiceListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface OtherInvoiceLineSnapshot {
  id: string;
  itemId: string;
  skuSnapshot: string;
  nameEnSnapshot: string;
  nameSiSnapshot: string;
  quantity: number;
  unitSellingPrice: Money;
  lineTotal: Money;
}

export interface OtherInvoiceCreatedLine extends OtherInvoiceLineSnapshot {
  invoiceId: string;
  unitCostSnapshot: Money;
}

export interface OtherInvoiceBusinessSnapshot {
  businessName: string;
  businessAddress: string | null;
  businessSalesPersonName: string | null;
  businessEmail: string | null;
  businessBankName: string | null;
  businessBankAccountHolderName: string | null;
  businessBankAccountNumber: string | null;
  businessBankBranch: string | null;
  businessPhone: string | null;
}

export interface OtherInvoiceDetail extends OtherInvoiceBusinessSnapshot {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  outletAddress: string | null;
  customerPhone: string | null;
  invoiceDate: string;
  subtotal: Money;
  discountPercent: Money;
  discountAmount: Money;
  packingCharge: Money;
  grandTotal: Money;
  status: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  creator: { displayName: string } | null;
  voider: { displayName: string } | null;
  items: OtherInvoiceLineSnapshot[];
}

export interface OtherInvoiceEditData extends OtherInvoiceDetail {
  revision: string;
  items: Array<OtherInvoiceLineSnapshot & {
    unitCostSnapshot: Money;
    stockQuantity: number | null;
    itemActive: boolean;
  }>;
}

export interface OtherInvoiceCreated extends OtherInvoiceBusinessSnapshot {
  id: string;
  invoiceNumber: string;
  customerName: string | null;
  outletAddress: string | null;
  customerPhone: string | null;
  invoiceDate: string;
  subtotal: Money;
  discountPercent: Money;
  discountAmount: Money;
  packingCharge: Money;
  grandTotal: Money;
  status: string;
  createdBy: string;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  items: OtherInvoiceCreatedLine[];
}

export interface OtherInvoiceVoidRequest {
  reason: string;
}

export interface OtherInvoiceVoidResponse {
  ok: true;
}
