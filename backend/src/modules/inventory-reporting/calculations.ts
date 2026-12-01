import { ADDITION_EVENT_LIMIT, COMPANY_CODES, REPORT_TIMEZONE, type AdditionRow, type CompanyRow, type DataStatus, type InvoiceRow, type ItemRow, type MovementRow, type SnapshotData, type StockStatus } from './types.js';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'variant' });
export function compareSku(a: string, b: string): number { return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0); }
export function classifyStock(item: ItemRow): StockStatus | null {
  if (!item.inventoryExists || item.quantity === null) return 'MISSING_INVENTORY';
  if (item.quantity < 0) return 'NEGATIVE_STOCK';
  if (item.quantity === 0) return 'OUT_OF_STOCK';
  if (item.threshold === null) return null;
  if (item.quantity <= item.threshold) return 'LOW_STOCK';
  return 'NORMAL';
}
function statusOf(warnings: string[], mismatchCount: number, missing: boolean): DataStatus {
  if (missing) return 'incomplete';
  if (mismatchCount) return 'unreconciled';
  return warnings.length ? 'warning' : 'reconciled';
}
function localDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: REPORT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
function safeQty(n: number): number {
  if (!Number.isSafeInteger(n)) throw new Error('Report quantity exceeds safe integer range');
  return n;
}
function itemSort<T extends { sku: string }>(rows: T[]): T[] { return rows.sort((a, b) => compareSku(a.sku, b.sku)); }

export function calculateReports(data: SnapshotData, metadataBase: Omit<import('./types.js').ReportMetadata, 'reconciliationStatus' | 'dataQualityWarnings' | 'period' | 'timezone' | 'itemScope'>) {
  const items = itemSort([...data.items]);
  const byId = new Map(items.map((x) => [x.id, x]));
  const movementByItem = new Map<string, MovementRow[]>();
  const invoiceByItem = new Map<string, InvoiceRow[]>();
  for (const movement of data.movements) { const rows = movementByItem.get(movement.itemId) ?? []; rows.push(movement); movementByItem.set(movement.itemId, rows); }
  for (const invoice of data.invoices) { const rows = invoiceByItem.get(invoice.itemId) ?? []; rows.push(invoice); invoiceByItem.set(invoice.itemId, rows); }
  const warnings: string[] = [];
  const unknownReasons = [...new Set(data.movements.filter((m) => !['opening_stock','purchase','sale','sale_edit','void_reversal','return','adjustment','other_invoice_edit'].includes(m.reason)).map((m) => m.reason))];
  if (unknownReasons.length) warnings.push(`UNKNOWN_MOVEMENT_REASONS:${unknownReasons.join(',')}`);
  const signIssues = data.movements.filter(m => ((m.reason==='opening_stock'||m.reason==='purchase')&&m.quantity<0) || (m.reason==='sale'&&m.quantity>0));
  if (signIssues.length) warnings.push(`UNEXPECTED_MOVEMENT_SIGNS:${signIssues.length}`);

  const itemCalc = items.map((item) => {
    const ms = movementByItem.get(item.id) ?? [];
    const ins = invoiceByItem.get(item.id) ?? [];
    const opening = ms.filter((m) => m.reason === 'opening_stock').reduce((n,m)=>n+m.positiveQuantity,0);
    const purchase = ms.filter((m) => m.reason === 'purchase').reduce((n,m)=>n+m.positiveQuantity,0);
    const added = opening + purchase;
    const student = ins.filter((x)=>x.invoiceType==='student').reduce((n,x)=>n+x.quantity,0);
    const otherBilling = ins.filter((x)=>x.invoiceType==='other').reduce((n,x)=>n+x.quantity,0);
    const adjustments = ms.filter((m)=>m.reason==='adjustment').reduce((n,m)=>n+m.quantity,0);
    const returns = ms.filter((m)=>m.reason==='return').reduce((n,m)=>n+m.quantity,0);
    const invoiceReasons = new Set(['sale','sale_edit','void_reversal','other_invoice_edit']);
    const otherNonInvoice = ms.filter((m)=>!invoiceReasons.has(m.reason) && m.reason!=='opening_stock' && m.reason!=='purchase' && m.reason!=='adjustment' && m.reason!=='return' && m.referenceKind!=='student' && m.referenceKind!=='other').reduce((n,m)=>n+m.quantity,0);
    const ledgerExpected = ms.reduce((n,m)=>n+m.quantity,0);
    const invoiceExpected = opening+purchase-student-otherBilling+
      ms.filter((m)=>m.reason==='opening_stock'||m.reason==='purchase').reduce((n,m)=>n+m.negativeQuantity,0)+adjustments+returns+otherNonInvoice;
    const actual = item.quantity;
    return { item, opening, purchase, added, student, otherBilling, adjustments, returns, otherNonInvoice, ledgerExpected, invoiceExpected, actual,
      ledgerDifference: actual === null ? null : actual-ledgerExpected,
      invoiceDifference: actual === null ? null : actual-invoiceExpected,
      status: classifyStock(item), movements: ms, invoices: ins };
  });
  const missingCount = itemCalc.filter(x=>x.actual===null).length;
  const missingThresholdCount = itemCalc.filter(x=>x.actual!==null&&x.item.threshold===null).length;
  const ledgerMismatches = itemCalc.filter(x=>x.ledgerDifference!==null&&x.ledgerDifference!==0).length;
  const invoiceMismatches = itemCalc.filter(x=>x.invoiceDifference!==null&&x.invoiceDifference!==0).length;
  const missingMapping = COMPANY_CODES.filter(code=>data.companies.filter(c=>c.code===code).length!==1);
  const extraCodes = [...new Set(data.invoices.filter(i=>i.invoiceType==='student'&&i.companyCode&&!COMPANY_CODES.includes(i.companyCode as typeof COMPANY_CODES[number])).map(i=>i.companyCode!))].sort();
  const unmappedCompanyQuantity = data.invoices.filter(i=>i.invoiceType==='student'&&i.companyCode===null).reduce((n,i)=>n+i.quantity,0);
  if (missingMapping.length) warnings.push(`COMPANY_MAPPING_INVALID:${missingMapping.join(',')}`);
  if (unmappedCompanyQuantity) warnings.push(`UNMAPPED_COMPANY_QUANTITY:${unmappedCompanyQuantity}`);
  if (missingThresholdCount) warnings.push(`MISSING_STOCK_THRESHOLDS:${missingThresholdCount}`);
  if (extraCodes.length) warnings.push(`ADDITIONAL_COMPANY_CODES:${extraCodes.join(',')}`);
  const badReferences = data.movements.filter((m) => {
    const referenceRequired = ['sale','sale_edit','other_invoice_edit','void_reversal'].includes(m.reason);
    return (referenceRequired && (m.referenceKind==='none'||m.referenceKind==='unmatched'||m.referenceKind==='ambiguous')) ||
      (m.reason==='sale_edit'&&m.referenceKind!=='student') ||
      (m.reason==='other_invoice_edit'&&m.referenceKind!=='other');
  }).length;
  if (badReferences) warnings.push(`MISSING_UNMATCHED_OR_AMBIGUOUS_MOVEMENT_REFERENCES:${badReferences}`);
  const alertedItemIds = new Set(data.alerts.filter(a=>a.unresolvedCount>0).map(a=>a.itemId));
  const expectedAlertIds = new Set(items.filter(i=>i.inventoryExists&&i.quantity!==null&&i.threshold!==null&&i.quantity<=i.threshold).map(i=>i.id));
  const alertSetDifference = new Set([...alertedItemIds,...expectedAlertIds]).size - [...alertedItemIds].filter(id=>expectedAlertIds.has(id)).length;
  const duplicateAlerts = data.alerts.reduce((n,a)=>n+Math.max(0,a.unresolvedCount-1),0);
  const alertMismatchCount = alertSetDifference + duplicateAlerts;
  if (alertMismatchCount) warnings.push(`STOCK_ALERT_INCONSISTENCIES:${alertMismatchCount}`);
  const reconStatus = statusOf(warnings, ledgerMismatches+invoiceMismatches, missingCount>0);
  const baseMeta = (period: 'current'|'all_time', status = reconStatus, extraWarnings = warnings) => ({ ...metadataBase, timezone: REPORT_TIMEZONE, itemScope: 'all' as const, period: { type: period, start: null, endExclusive: null }, reconciliationStatus: status, dataQualityWarnings: extraWarnings });

  const stock = {
    metadata: baseMeta('current',missingCount||missingThresholdCount?'incomplete':reconStatus),
    summary: {
      totalItems: items.length, activeItems: items.filter(i=>i.isActive).length, inactiveItems: items.filter(i=>!i.isActive).length,
      totalAddedStock: safeQty(itemCalc.reduce((n,x)=>n+x.added,0)), positiveStockUnits: missingCount?null:safeQty(itemCalc.reduce((n,x)=>n+Math.max(0,x.actual??0),0)),
      negativeStockDeficit: missingCount?null:safeQty(itemCalc.reduce((n,x)=>n+Math.max(0,-(x.actual??0)),0)), netAvailableStock: missingCount?null:safeQty(itemCalc.reduce((n,x)=>n+(x.actual??0),0)),
      missingInventoryCount: missingCount, missingThresholdCount, statusCounts: Object.fromEntries((['NORMAL','LOW_STOCK','OUT_OF_STOCK','NEGATIVE_STOCK','MISSING_INVENTORY'] as StockStatus[]).map(s=>[s,itemCalc.filter(x=>x.status===s).length])),
      unresolvedAlertCount: data.alerts.reduce((n,a)=>n+a.unresolvedCount,0), unresolvedAlertItemCount: alertedItemIds.size, alertMismatchCount,
    },
    items: itemCalc.map(x=>({ itemId:x.item.id, sku:x.item.sku, nameEn:x.item.nameEn, nameSi:x.item.nameSi, isActive:x.item.isActive, openingStockQuantity:x.opening, purchaseQuantity:x.purchase, totalAddedStock:x.added, availableStock:x.actual, lowStockThreshold:x.item.threshold, status:x.status })),
  };

  const distribution = {
    metadata: baseMeta('all_time', statusOf(warnings, ledgerMismatches+invoiceMismatches, missingCount>0||missingMapping.length>0)),
    summary: { ledgerMismatchCount:ledgerMismatches, invoiceMismatchCount:invoiceMismatches, totalAddedStock:stock.summary.totalAddedStock, availableStock:stock.summary.netAvailableStock },
    items: itemCalc.map(x=>{
      const companyQty = Object.fromEntries(COMPANY_CODES.map(code=>[code,x.invoices.filter(i=>i.invoiceType==='student'&&i.companyCode===code).reduce((n,i)=>n+i.quantity,0)]));
      const otherCompanies = x.invoices.filter(i=>i.invoiceType==='student'&&i.companyCode!==null&&!COMPANY_CODES.includes(i.companyCode as typeof COMPANY_CODES[number])).reduce((n,i)=>n+i.quantity,0);
      const unmappedCompanyQuantity = x.invoices.filter(i=>i.invoiceType==='student'&&i.companyCode===null).reduce((n,i)=>n+i.quantity,0);
      const studentBilling = x.invoices.filter(i=>i.invoiceType==='student').reduce((n,i)=>n+i.quantity,0);
      return { sku:x.item.sku,nameEn:x.item.nameEn,totalAddedStock:x.added,companyQuantities:companyQty,otherCompanyQuantity:otherCompanies,unmappedCompanyQuantity,studentBillingQuantity:studentBilling,otherBillingQuantity:x.otherBilling,signedAdjustments:x.adjustments,signedReturns:x.returns,otherNonInvoiceMovements:x.otherNonInvoice,availableStock:x.actual,expectedLedgerStock:x.ledgerExpected,ledgerDifference:x.ledgerDifference,expectedInvoiceStock:x.invoiceExpected,invoiceDifference:x.invoiceDifference };
    }),
  };

  const additionRows = data.additions.map((a)=>({ ...a, localDate:localDate(a.createdAt), movementType:a.reason==='opening_stock'?'OPENING_STOCK':'PURCHASE', sku:byId.get(a.itemId)?.sku??null,nameEn:byId.get(a.itemId)?.nameEn??null }));
  const grouped = new Map<string,{date:string;openingStockQuantity:number;purchaseQuantity:number;totalQuantity:number;eventCount:number}>();
  for(const row of additionRows){const g=grouped.get(row.localDate)??{date:row.localDate,openingStockQuantity:0,purchaseQuantity:0,totalQuantity:0,eventCount:0}; if(row.reason==='opening_stock')g.openingStockQuantity+=row.quantity;else g.purchaseQuantity+=row.quantity;g.totalQuantity+=row.quantity;g.eventCount++;grouped.set(row.localDate,g);}
  const additions = { metadata:baseMeta('all_time',data.additionEventCount>ADDITION_EVENT_LIMIT?'incomplete':reconStatus,data.additionEventCount>ADDITION_EVENT_LIMIT?[...warnings,'ADDITION_HISTORY_NOT_RETURNED']:warnings),summary:{eventCount:data.additionEventCount,returnedEventCount:additionRows.length,totalQuantity:itemCalc.reduce((n,x)=>n+x.added,0),openingStockQuantity:itemCalc.reduce((n,x)=>n+x.opening,0),purchaseQuantity:itemCalc.reduce((n,x)=>n+x.purchase,0)},days:[...grouped.values()].sort((a,b)=>a.date.localeCompare(b.date)),events:additionRows.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)) };

  const costCents=(cost:string|null):bigint|null=>{if(cost===null||!/^\d+(\.\d{1,2})?$/.test(cost))return null;const [whole,frac='']=cost.split('.');return BigInt(whole)*100n+BigInt((frac+'00').slice(0,2));};
  const money=(cents:bigint|null):string|null=>cents===null?null:`${cents<0n?'-':''}${(cents<0n?-cents:cents)/100n}.${String((cents<0n?-cents:cents)%100n).padStart(2,'0')}`;
  let missingCosts=0, invalidCosts=0, zeroCosts=0;
  const valued=itemCalc.map(x=>{const cents=costCents(x.item.costPrice);if(x.item.costPrice===null)missingCosts++;else if(cents===null)invalidCosts++;else if(cents===0n)zeroCosts++;const netInvoiceDepletion=x.student+x.otherBilling;const hasBalance=x.actual!==null;const positiveValue=cents===null||!hasBalance?null:BigInt(Math.max(0,x.actual!))*cents;const deficitValue=cents===null||!hasBalance?null:BigInt(Math.max(0,-x.actual!))*cents;return {sku:x.item.sku,nameEn:x.item.nameEn,unitCost:cents===null?null:money(cents),openingStock:x.opening,purchaseQuantity:x.purchase,totalAddedStock:x.added,netInvoiceDepletion,signedAdjustments:x.adjustments,signedReturns:x.returns,signedOtherMovements:x.otherNonInvoice,availableStock:x.actual,estimatedAddedValue:money(cents===null?null:BigInt(x.added)*cents),estimatedInvoiceDepletionValue:money(cents===null?null:BigInt(netInvoiceDepletion)*cents),estimatedAdjustmentValue:money(cents===null?null:BigInt(x.adjustments)*cents),estimatedReturnsValue:money(cents===null?null:BigInt(x.returns)*cents),estimatedOtherMovementValue:money(cents===null?null:BigInt(x.otherNonInvoice)*cents),estimatedPositiveInventoryValue:money(positiveValue),estimatedNegativeStockDeficitValue:money(deficitValue),estimatedNetInventoryValue:money(cents===null||!hasBalance?null:BigInt(x.actual!)*cents)};});
  const valuationIncomplete=missingCosts+invalidCosts>0||missingCount>0;
  const sumMoney=(field:'estimatedPositiveInventoryValue'|'estimatedNegativeStockDeficitValue'|'estimatedNetInventoryValue')=>valuationIncomplete?null:money(valued.reduce((n,x)=>n+(x[field]===null?0n:BigInt(x[field]!.replace('.',''))),0n));
  const valuationWarnings=[...warnings];
  if(missingCosts)valuationWarnings.push('COST_MISSING');
  if(invalidCosts)valuationWarnings.push(`COST_INVALID:${invalidCosts}`);
  if(zeroCosts)valuationWarnings.push(`ZERO_CATALOG_COST:${zeroCosts}`);
  if(valuationIncomplete)valuationWarnings.push('VALUATION_TOTALS_INCOMPLETE');
  const valuation={metadata:baseMeta('all_time',valuationIncomplete?'incomplete':zeroCosts?'warning':reconStatus,valuationWarnings),currency:'LKR',valuationMethod:'CURRENT_CATALOG_COST_ESTIMATE',summary:{missingCostCount:missingCosts,invalidCostCount:invalidCosts,zeroCostCount:zeroCosts,positiveInventoryValue:sumMoney('estimatedPositiveInventoryValue'),negativeStockDeficitValue:sumMoney('estimatedNegativeStockDeficitValue'),netInventoryValue:sumMoney('estimatedNetInventoryValue')},items:valued};
  return {stock,distribution,additions,valuation};
}
