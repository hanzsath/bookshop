// Small synthetic aggregate fixture for calculator arithmetic only.
export const syntheticInventoryAggregate = Object.freeze({
  items: 3, activeItems: 2, inactiveItems: 1, inventoryRecords: 3,
  positiveStockUnits: 15, negativeStockDeficit: 4, netAvailableStock: 11,
  openingStock: 30, purchases: 8, totalAddedStock: 38,
  studentBilling: 16, otherBilling: 3, signedAdjustments: -8,
  stockMovementSale: -22, saleEdit: 1, voidReversal: 2,
  ledgerMismatches: 0, invoiceMismatches: 0,
  statuses: { normal: 1, low: 1, zero: 0, negative: 1 },
  companies: {
    ALPHA1: { invoices: 1, quantity: 1 },
    ALPHA2: { invoices: 1, quantity: 2 },
    OMEGA1: { invoices: 1, quantity: 3 },
    OMEGA2: { invoices: 1, quantity: 4 },
    SIRIYO: { invoices: 1, quantity: 6 },
  },
  valuationLkr: { positive: '105.00', deficit: '20.00', net: '85.00' },
  unresolvedAlerts: 1, alertedItems: 1, alertInconsistencies: 0,
});
