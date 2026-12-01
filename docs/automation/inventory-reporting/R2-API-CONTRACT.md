# R2 — Automation API Contract

All paths below are mounted under `/api/automation`. All responses set `Cache-Control: no-store`; application-level `/api` security middleware remains in place. Authorization is a bearer token in the `Authorization` header only. Query parameters cannot select or elevate a scope.

| Endpoint | Scope | Snapshot contents |
|---|---|---|
| `GET /api/automation/reports/stock` | operational or valuation credential | Current all-item stock and alert reconciliation; no cost fields |
| `GET /api/automation/reports/stock-distribution` | operational or valuation credential | All-time additions, completed student quantities by stable code, Other Billing and both reconciliations |
| `GET /api/automation/reports/stock-additions` | operational or valuation credential | Complete all-time positive opening/purchase events, grouped by Colombo date |
| `GET /api/automation/reports/stock-valuation` | valuation credential only | Current catalog cost estimates in LKR |
| `GET /api/automation/reports/digest` | operational or valuation credential | One shared snapshot; operational projection has stock/distribution/additions, valuation credential receives all four reports |

The legacy `GET /api/automation/stock/daily-report?date=YYYY-MM-DD` route retains its prior response, date parsing, and `AUTOMATION_API_TOKEN` authentication. It remains a separate legacy definition and is not part of the new snapshot contract.

## Metadata shape

```json
{
  "metadata": {
    "schemaVersion": "1.0",
    "snapshotId": "synthetic-uuid",
    "snapshotAt": "2026-11-30T12:00:00.000Z",
    "generatedAt": "2026-11-30T12:00:01.000Z",
    "reportDate": "2026-11-30",
    "timezone": "Asia/Colombo",
    "itemScope": "all",
    "period": { "type": "current", "start": null, "endExclusive": null },
    "reconciliationStatus": "reconciled",
    "dataQualityWarnings": []
  }
}
```

`snapshotAt` marks the transaction start, while `generatedAt` marks application calculation time. `current` means current database inventory as seen by this request, not a historical closing balance. All report objects returned by the digest share the same `snapshotId`, `snapshotAt`, `generatedAt` and `reportDate`; period types can differ (`current` versus `all_time`).

## Operational projection example (synthetic)

```json
{
  "metadata": { "schemaVersion": "1.0", "snapshotId": "synthetic-uuid" },
  "stock": {
    "summary": { "totalItems": 1, "activeItems": 1, "inactiveItems": 0, "netAvailableStock": -2 },
    "items": [{ "itemId": "synthetic-item", "sku": "001", "nameEn": "Synthetic exercise book", "nameSi": "", "isActive": true, "openingStockQuantity": 3, "purchaseQuantity": 0, "totalAddedStock": 3, "availableStock": -2, "lowStockThreshold": 10, "status": "NEGATIVE_STOCK" }]
  },
  "distribution": { "items": [{ "sku": "001", "companyQuantities": { "ALPHA1": 0, "ALPHA2": 0, "OMEGA1": 0, "OMEGA2": 0, "SIRIYO": 0 }, "otherCompanyQuantity": 0, "unmappedCompanyQuantity": 0, "otherBillingQuantity": 0, "availableStock": -2 }] },
  "additions": { "summary": { "eventCount": 1, "totalQuantity": 3 }, "days": [], "events": [] }
}
```

The operational response is explicitly projected and must never contain current unit costs or valuation values. Company quantities are keyed by stable company codes; additional and unmapped quantities have separate fields.

## Valuation example (synthetic)

Money is serialized as decimal strings with two decimal places. A missing/invalid cost produces `null` item values and null aggregate totals rather than an implied zero.

```json
{
  "currency": "LKR",
  "valuationMethod": "CURRENT_CATALOG_COST_ESTIMATE",
  "summary": { "missingCostCount": 0, "invalidCostCount": 0, "zeroCostCount": 0, "positiveInventoryValue": "2.50", "negativeStockDeficitValue": "0.00", "netInventoryValue": "2.50" },
  "items": [{ "sku": "001", "nameEn": "Synthetic exercise book", "unitCost": "1.25", "availableStock": 2, "estimatedPositiveInventoryValue": "2.50", "estimatedNegativeStockDeficitValue": "0.00", "estimatedNetInventoryValue": "2.50" }]
}
```

These are current-cost estimates only, not acquisition expenditure, actual cost of goods sold or an accounting valuation method.

## Machine-readable errors

| Status | Code | Meaning |
|---|---|---|
| 401 | `REPORT_UNAUTHORIZED` | Missing or invalid bearer token |
| 403 | `REPORT_FORBIDDEN` | A recognized credential does not include the requested scope |
| 503 | `REPORT_AUTH_NOT_CONFIGURED` | Required credential is absent |
| 413 | `ADDITION_HISTORY_TOO_LARGE` | Complete all-time addition events exceed the 20,000 response cap |
| 503 | `REPORT_UNAVAILABLE` | Snapshot/query/transaction failed; details are intentionally hidden |

## Legacy compatibility

The existing daily report route continues to use `AUTOMATION_API_TOKEN` and its existing `date` query and payload. No new report route is used to rewrite or reinterpret the old n8n payload. Historical discrepancy RCA remains open pending original request time, deployed endpoint output and sanitized workflow transformation evidence.
