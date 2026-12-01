import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReports, classifyStock, compareSku } from '../src/modules/inventory-reporting/calculations.js';
import { createReportAuth } from '../src/modules/inventory-reporting/auth.js';
import { generateReports } from '../src/modules/inventory-reporting/snapshot-service.js';
import { createReportHandlers } from '../src/modules/inventory-reporting/handlers.js';
import type { SnapshotData } from '../src/modules/inventory-reporting/types.js';
import { syntheticInventoryAggregate as baseline } from './fixtures/inventory-reporting-synthetic-aggregate.js';

const item = (id: string, sku: string, quantity: number | null, threshold = 10, costPrice: string | null = '1.25') => ({ id, sku, nameEn: `Synthetic ${sku}`, nameSi: '', isActive: true, costPrice, inventoryExists: quantity !== null, quantity, threshold: quantity === null ? null : threshold });
const movement = (itemId:string,reason:string,quantity:number,referenceKind:'student'|'other'|'unmatched'|'ambiguous'|'none') => ({itemId,reason,quantity,positiveQuantity:Math.max(0,quantity),negativeQuantity:Math.min(0,quantity),count:1,referenceKind});
const metadata = { schemaVersion: '1.0' as const, snapshotId: 'synthetic-snapshot', snapshotAt: '2026-11-30T12:00:00.000Z', generatedAt: '2026-11-30T12:00:01.000Z', reportDate: '2026-11-30' };
function fixture(items = [item('i1','001',5),item('i2','2',0),item('i3','10',-2)]) : SnapshotData {
  return { snapshotAt: metadata.snapshotAt, items, companies: ['ALPHA1','ALPHA2','OMEGA1','OMEGA2','SIRIYO'].map((code,i)=>({id:`c${i}`,code,name:code,isActive:true})), movements: [], invoices: [], additions: [], additionEventCount: 0, alerts: [] };
}

test('all-item scope preserves inactive rows, leading-zero SKUs, and deterministic natural ordering', () => {
  const data=fixture([item('a','10',3),{...item('b','001',4),isActive:false},item('c','2',8)]);
  const reports=calculateReports(data,metadata);
  assert.deepEqual(reports.stock.items.map(x=>x.sku),['001','2','10']);
  assert.equal(reports.stock.items.length,3);
  assert.equal(reports.stock.items[0].isActive,false);
});

test('status precedence distinguishes missing, negative, zero, inclusive low threshold, and normal',()=>{
  assert.equal(classifyStock(item('m','m',null)),'MISSING_INVENTORY');
  assert.equal(classifyStock(item('n','n',-1)),'NEGATIVE_STOCK');
  assert.equal(classifyStock(item('z','z',0)),'OUT_OF_STOCK');
  assert.equal(classifyStock(item('l','l',10,10)),'LOW_STOCK');
  assert.equal(classifyStock(item('o','o',11,10)),'NORMAL');
});

test('missing thresholds are not silently defaulted and make a positive status undetermined',()=>{
  const row={...item('i','01',8),threshold:null};
  assert.equal(classifyStock(row),null);
  const report=calculateReports(fixture([row]),metadata).stock;
  assert.equal(report.summary.missingThresholdCount,1);
  assert.equal(report.items[0].lowStockThreshold,null);
  assert.equal(report.items[0].status,null);
  assert.equal(report.metadata.reconciliationStatus,'incomplete');
});

test('synthetic aggregate arithmetic is internally consistent',()=>{
  assert.equal(baseline.openingStock+baseline.purchases,baseline.totalAddedStock);
  assert.equal(baseline.totalAddedStock-baseline.studentBilling-baseline.otherBilling+baseline.signedAdjustments,baseline.netAvailableStock);
  assert.equal(baseline.openingStock+baseline.purchases+baseline.stockMovementSale+baseline.saleEdit+baseline.voidReversal+baseline.signedAdjustments,baseline.netAvailableStock);
  assert.equal(baseline.positiveStockUnits-baseline.negativeStockDeficit,baseline.netAvailableStock);
  assert.equal(Object.values(baseline.companies).reduce((sum,c)=>sum+c.quantity,0),baseline.studentBilling);
  assert.deepEqual([baseline.items,baseline.activeItems,baseline.inactiveItems,baseline.statuses.normal,baseline.statuses.low,baseline.statuses.zero,baseline.statuses.negative],[3,2,1,1,1,0,1]);
});

test('company codes stay separate and additional companies remain disclosed',()=>{
  const data=fixture([item('i','01',10)]);
  data.invoices=[
    ...['ALPHA1','ALPHA2','OMEGA1','OMEGA2','SIRIYO'].map(code=>({itemId:'i',companyCode:code,quantity:1,invoiceType:'student' as const})),
    {itemId:'i',companyCode:'EXTRA',quantity:2,invoiceType:'student'},
    {itemId:'i',companyCode:null,quantity:3,invoiceType:'student'},
    {itemId:'i',companyCode:null,quantity:4,invoiceType:'other'},
  ];
  const row=calculateReports(data,metadata).distribution.items[0];
  assert.deepEqual(row.companyQuantities,{ALPHA1:1,ALPHA2:1,OMEGA1:1,OMEGA2:1,SIRIYO:1});
  assert.equal(row.otherCompanyQuantity,2);
  assert.equal(row.unmappedCompanyQuantity,3);
  assert.equal(row.otherBillingQuantity,4);
});

test('missing company code mapping marks distribution incomplete',()=>{
  const data=fixture([item('i','01',1)]);data.companies=data.companies.filter(c=>c.code!=='SIRIYO');
  const report=calculateReports(data,metadata).distribution;
  assert.equal(report.metadata.reconciliationStatus,'incomplete');
  assert.ok(report.metadata.dataQualityWarnings.some(w=>w.includes('COMPANY_MAPPING_INVALID:SIRIYO')));
});

test('calculated stock statuses reconcile independently to persisted unresolved alerts',()=>{
  const data=fixture([item('low','01',5),item('normal','02',12),item('negative','03',-1)]);
  data.alerts=[{itemId:'low',unresolvedCount:1},{itemId:'negative',unresolvedCount:1}];
  const report=calculateReports(data,metadata).stock;
  assert.equal(report.summary.unresolvedAlertCount,2);
  assert.equal(report.summary.unresolvedAlertItemCount,2);
  assert.equal(report.summary.alertMismatchCount,0);
  data.alerts=data.alerts.map(alert=>alert.itemId==='low'?{...alert,unresolvedCount:2}:alert);
  const inconsistent=calculateReports(data,metadata).stock;
  assert.equal(inconsistent.summary.alertMismatchCount,1);
});

test('invoice quantities are used independently from movement edit and void-reversal rows',()=>{
  const data=fixture([item('i','01',4)]);
  data.movements=[movement('i','sale',-8,'student'),movement('i','sale_edit',2,'student'),movement('i','void_reversal',1,'student'),movement('i','opening_stock',9,'none')];
  data.invoices=[{itemId:'i',companyCode:'ALPHA1',quantity:5,invoiceType:'student'}];
  const row=calculateReports(data,metadata).distribution.items[0];
  assert.equal(row.studentBillingQuantity,5);
  assert.equal(row.expectedLedgerStock,4);
  assert.equal(row.expectedInvoiceStock,4);
});

test('Other Billing remains separate and decimal valuation preserves cents',()=>{
  const data=fixture([item('i','01',3,10,'0.10')]);
  data.movements=[movement('i','opening_stock',10,'none'),movement('i','sale',-7,'student')];
  data.invoices=[{itemId:'i',companyCode:'ALPHA1',quantity:5,invoiceType:'student'},{itemId:'i',companyCode:null,quantity:2,invoiceType:'other'}];
  const reports=calculateReports(data,metadata);
  assert.equal(reports.valuation.items[0].estimatedPositiveInventoryValue,'0.30');
  assert.equal(reports.valuation.items[0].estimatedNegativeStockDeficitValue,'0.00');
  assert.equal(reports.valuation.items[0].estimatedNetInventoryValue,'0.30');
  assert.equal(reports.distribution.items[0].otherBillingQuantity,2);
});

test('missing inventory is not silently converted to zero and missing cost remains unknown',()=>{
  const reports=calculateReports(fixture([item('i','01',null,10,null)]),metadata);
  assert.equal(reports.stock.items[0].availableStock,null);
  assert.equal(reports.stock.items[0].status,'MISSING_INVENTORY');
  assert.equal(reports.stock.summary.netAvailableStock,null);
  assert.equal(reports.valuation.items[0].estimatedNetInventoryValue,null);
  assert.equal(reports.valuation.summary.missingCostCount,1);
  assert.equal(reports.valuation.metadata.reconciliationStatus,'incomplete');
  assert.equal(reports.valuation.summary.netInventoryValue,null);
});

test('an explicit zero cost remains zero and is reported as a valuation warning',()=>{
  const reports=calculateReports(fixture([item('i','001',-2,10,'0.00')]),metadata);
  assert.equal(reports.valuation.summary.zeroCostCount,1);
  assert.equal(reports.valuation.items[0].estimatedNegativeStockDeficitValue,'0.00');
  assert.equal(reports.valuation.metadata.reconciliationStatus,'warning');
});

test('empty input returns empty reports and zero aggregate quantities',()=>{
  const reports=calculateReports(fixture([]),metadata);
  assert.equal(reports.stock.summary.totalItems,0);
  assert.equal(reports.stock.summary.netAvailableStock,0);
  assert.deepEqual(reports.additions.events,[]);
  assert.equal(reports.additions.summary.eventCount,0);
});

test('Colombo local date grouping handles UTC instants around midnight',()=>{
  const data=fixture([item('i','01',3)]);
  data.additionEventCount=2;
  data.additions=[
    {id:'a',itemId:'i',reason:'opening_stock',quantity:2,createdAt:'2026-11-29T18:29:59.000Z',actorDisplay:null},
    {id:'b',itemId:'i',reason:'purchase',quantity:1,createdAt:'2026-11-29T18:30:00.000Z',actorDisplay:'Manager'},
  ];
  const additions=calculateReports(data,metadata).additions;
  assert.deepEqual(additions.days.map(x=>x.date),['2026-11-29','2026-11-30']);
  assert.equal(additions.summary.eventCount,2);
});

test('SKU comparison is deterministic and natural',()=>assert.ok(compareSku('2','10')<0));

function mockHttp(token?:string){
  let status=200;let body:unknown;const locals:Record<string,unknown>={};
  const req={query:{scope:'valuation'},get:(name:string)=>name.toLowerCase()==='authorization'?token:undefined};
  const res={locals,status:(n:number)=>{status=n;return res;},json:(v:unknown)=>{body=v;return res;}};
  return {req,res,get status(){return status;},get body(){return body;},locals};
}
test('operational auth accepts operational token but cannot authorize valuation; absent financial configuration fails closed',()=>{
  const operational='operational-token-with-at-least-thirty-two-characters';
  const financial='financial-token-with-at-least-thirty-two-characters';
  const route=mockHttp(`Bearer ${operational}`);let next=false;
  createReportAuth({operational,valuation:financial},['valuation'])(route.req as never,route.res as never,()=>{next=true;});
  assert.equal(next,false);assert.equal(route.status,403);
  const noConfig=mockHttp('Bearer arbitrary-token');
  createReportAuth({},['valuation'])(noConfig.req as never,noConfig.res as never,()=>{});
  assert.equal(noConfig.status,503);
  const finance=mockHttp(`Bearer ${financial}`);let authorized=false;
  createReportAuth({operational,valuation:financial},['valuation'])(finance.req as never,finance.res as never,()=>{authorized=true;});
  assert.equal(authorized,true);assert.equal(finance.locals.inventoryReportScope,'valuation');
});

test('operational report auth ignores query privileges and assigns only configured scope',()=>{
  const token='operational-token-with-at-least-thirty-two-characters';
  const route=mockHttp(`Bearer ${token}`);let next=false;
  createReportAuth({operational:token},['operational','valuation'])(route.req as never,route.res as never,()=>{next=true;});
  assert.equal(next,true);assert.equal(route.locals.inventoryReportScope,'operational');
});

test('snapshot service requests one read-only repeatable-read transaction and does not write data',async()=>{
  const calls:string[]=[];const setupSql:string[]=[];const readSql:string[]=[];const itemSelects:Record<string,unknown>[]=[];let options:unknown;
  const tx={
    $executeRaw:async(q:unknown)=>{calls.push('execute');setupSql.push((q as {sql:string}).sql);return 0;},
    $queryRaw:async(q:unknown)=>{calls.push('queryRaw');const sql=(q as {sql:string}).sql;readSql.push(sql);return sql.includes("current_setting('transaction_read_only')")?[{database:'bookshop',postgres_version:'PostgreSQL 16',transaction_read_only:'on',transaction_isolation:'repeatable read',timezone:'Asia/Colombo'}]:sql.includes('transaction_timestamp()')?[{snapshot_at:new Date(metadata.snapshotAt)}]:[];},
    item:{findMany:async(args:unknown)=>{itemSelects.push((args as {select:Record<string,unknown>}).select);return []; }},company:{findMany:async()=>[]},stockAlert:{groupBy:async()=>[]},
    stockMovement:{count:async()=>0,findMany:async()=>{throw new Error('unexpected event query');}},
  };
  const client={$transaction:async(callback:(client:unknown)=>Promise<unknown>,opts:unknown)=>{options=opts;return callback(tx);}};
  const reports=await generateReports({client:client as never,includeAdditionEvents:false,includeValuation:false});
  assert.deepEqual(options,{isolationLevel:'RepeatableRead',maxWait:3000,timeout:35000});
  assert.equal(calls.filter(c=>c==='execute').length,4);
  assert.deepEqual(setupSql,['SET TRANSACTION READ ONLY',"SET LOCAL statement_timeout = '30s'","SET LOCAL lock_timeout = '3s'","SET LOCAL TIME ZONE 'Asia/Colombo'"]);
  assert.ok(readSql.every(q=>q.trimStart().startsWith('SELECT')));
  assert.ok(readSql[0].includes("current_setting('transaction_read_only')"));
  assert.ok(readSql.some(q=>q.includes("WHERE s.status = 'completed'")));
  assert.ok(readSql.some(q=>q.includes("WHERE oi.status = 'completed'")));
  assert.equal('costPrice' in itemSelects[0],false);
  await generateReports({client:client as never,includeAdditionEvents:false,includeValuation:true});
  assert.equal('costPrice' in itemSelects[1],true);
  assert.equal(reports.stock.metadata.snapshotId,reports.valuation.metadata.snapshotId);
});

test('snapshot service aborts before report retrieval unless the transaction is verified read-only',async()=>{
  let itemQueryCount=0;
  const tx={
    $executeRaw:async()=>0,
    $queryRaw:async()=>[{transaction_read_only:'off',transaction_isolation:'repeatable read',timezone:'Asia/Colombo'}],
    item:{findMany:async()=>{itemQueryCount++;return[];}},company:{findMany:async()=>[]},stockAlert:{groupBy:async()=>[]},
    stockMovement:{count:async()=>0,findMany:async()=>[]},
  };
  const client={$transaction:async(callback:(client:unknown)=>Promise<unknown>)=>callback(tx)};
  await assert.rejects(generateReports({client:client as never}),/transaction safety configuration/);
  assert.equal(itemQueryCount,0);
});

test('snapshot service exposes verified transaction identity before report reads',async()=>{
  let verification:unknown;
  const tx={
    $executeRaw:async()=>0,
    $queryRaw:async(q:unknown)=>{const sql=(q as {sql:string}).sql;return sql.includes("current_setting('transaction_read_only')")?[{database:'bookshop',postgres_version:'PostgreSQL 16.14',transaction_read_only:'on',transaction_isolation:'repeatable read',timezone:'Asia/Colombo'}]:sql.includes('transaction_timestamp()')?[{snapshot_at:new Date(metadata.snapshotAt)}]:[];},
    item:{findMany:async()=>[]},company:{findMany:async()=>[]},stockAlert:{groupBy:async()=>[]},stockMovement:{count:async()=>0,findMany:async()=>[]},
  };
  const client={$transaction:async(callback:(client:unknown)=>Promise<unknown>)=>callback(tx)};
  await generateReports({client:client as never,onTransactionVerified:(value)=>{verification=value;}});
  assert.deepEqual(verification,{database:'bookshop',postgresVersion:'PostgreSQL 16.14',transactionReadOnly:'on',transactionIsolation:'repeatable read',timezone:'Asia/Colombo'});
});

test('operational digest is one service call, no-store, and has no financial fields',async()=>{
  let calls=0;let cache='';let body:unknown;let financialRead=true;
  const reports=calculateReports(fixture([item('i','001',2)]),metadata);
  const handler=createReportHandlers(async(options)=>{calls++;financialRead=options.includeValuation??true;return reports;}).digest;
  const res={locals:{inventoryReportScope:'operational'},setHeader:(name:string,value:string)=>{if(name==='Cache-Control')cache=value;},json:(value:unknown)=>{body=value;return res;},status:()=>res};
  await handler({} as never,res as never);
  assert.equal(calls,1);assert.equal(cache,'no-store');assert.equal(financialRead,false);
  const serialized=JSON.stringify(body);
  assert.equal(serialized.includes('valuation'),false);assert.equal(serialized.includes('unitCost'),false);assert.equal(serialized.includes('estimatedNetInventoryValue'),false);
});

test('authorized digest includes valuation from the same single generated snapshot',async()=>{
  let calls=0;let financialRead=false;let body:unknown;
  const reports=calculateReports(fixture([item('i','001',2)]),metadata);
  const handler=createReportHandlers(async(options)=>{calls++;financialRead=options.includeValuation===true;return reports;}).digest;
  const res={locals:{inventoryReportScope:'valuation'},setHeader:()=>{},json:(v:unknown)=>{body=v;return res;},status:()=>res};
  await handler({} as never,res as never);
  assert.equal(calls,1);assert.equal(financialRead,true);
  const digest=body as {stock:{metadata:{snapshotId:string}};valuation:{metadata:{snapshotId:string}}};
  assert.equal(digest.stock.metadata.snapshotId,digest.valuation.metadata.snapshotId);
});

test('oversized addition result remains an explicit non-truncating error',async()=>{
  let body:unknown;let status=200;
  const handler=createReportHandlers(async()=>{throw Object.assign(new Error('All-time addition history exceeds the documented response limit'),{status:413,code:'ADDITION_HISTORY_TOO_LARGE'});}).additions;
  const res={locals:{inventoryReportScope:'operational'},setHeader:()=>{},json:(v:unknown)=>{body=v;return res;},status:(n:number)=>{status=n;return res;}};
  await handler({} as never,res as never);
  assert.equal(status,413);assert.equal((body as {code:string}).code,'ADDITION_HISTORY_TOO_LARGE');
});

test('valuation handler returns the authorized valuation projection and safe errors',async()=>{
  const reports=calculateReports(fixture([item('i','001',2)]),metadata);
  let body:unknown;let status=200;
  const handler=createReportHandlers(async()=>reports).valuation;
  const res={locals:{inventoryReportScope:'valuation'},setHeader:()=>{},json:(v:unknown)=>{body=v;return res;},status:(n:number)=>{status=n;return res;}};
  await handler({} as never,res as never);
  assert.equal(status,200);assert.equal((body as {valuationMethod?:string}).valuationMethod,'CURRENT_CATALOG_COST_ESTIMATE');

  const broken=createReportHandlers(async()=>{throw new Error('database password must not leak');}).stock;
  await broken({} as never,res as never);
  assert.equal(status,503);assert.equal(JSON.stringify(body).includes('password'),false);
});
