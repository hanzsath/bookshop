/*
 * Database-free installation migration-state prototype (extended for S0C.3).
 *
 * This module accepts a synthetic/externally verified inventory. It deliberately
 * imports no Prisma client, reads no environment variables, and opens no
 * connections. It is not a migration runner or a PostgreSQL catalog inspector.
 */

export const HISTORICAL_PRISMA_MIGRATIONS = Object.freeze([
  '20261108130000_company_permissions',
  '20261110120000_permission_foundation',
  '20261114120000_sales_edit_permission',
  '20261114130000_allow_sale_edit_stock_movement',
  '20261114160000_student_barcode',
  '20261114210000_employee_nic_garment_salary',
  '20261116063500_other_invoice_edit_stock_movement',
  '20261116100000_other_invoice_market_price_snapshot',
  '20261117111500_other_invoice_bank_snapshots',
  '20261119120000_allow_duplicate_student_barcodes',
  '20261120120000_items_view_permission',
  '20261120130000_sale_item_sku_snapshots',
  '20261127181500_stock_alert_partial_unique',
]);

export const FORWARD_RECONCILIATION_MIGRATIONS = Object.freeze([
  '20261202100000_item_color_forward_reconciliation',
  '20261202110000_user_preferences_forward_reconciliation',
  '20261202120000_installation_attestation_reconciliation',
]);

export const SUPPORTED_PRISMA_MIGRATIONS = Object.freeze([
  ...HISTORICAL_PRISMA_MIGRATIONS,
  ...FORWARD_RECONCILIATION_MIGRATIONS,
]);

const refuse = (status, reason) => ({ status, plan: 'refuse', reason });

function exactPrefix(history, expectedChecksums) {
  if (!Array.isArray(history)) return { valid: false, names: [] };
  const names = history.map((entry) => entry?.name);
  if (new Set(names).size !== names.length) return { valid: false, names };
  if (names.some((name, index) => SUPPORTED_PRISMA_MIGRATIONS[index] !== name)) {
    return { valid: false, names };
  }
  if (history.some((entry) => entry?.state !== 'applied')) {
    return { valid: false, names };
  }
  if (history.some((entry) => typeof expectedChecksums?.[entry.name] !== 'string' ||
      entry.checksum !== expectedChecksums[entry.name])) {
    return { valid: false, names };
  }
  return { valid: true, names };
}

/**
 * Classify a pre-computed schema inventory against a test/approved manifest.
 * Fingerprints must represent canonicalized object definitions, not table names.
 */
export function classifyMigrationState(snapshot, manifest) {
  if (!snapshot || !manifest ||
      !Array.isArray(snapshot.objects) ||
      !Array.isArray(snapshot.migrationHistory) ||
      !Array.isArray(snapshot.missingRequiredObjects) ||
      !Array.isArray(snapshot.unexpectedObjects) ||
      typeof snapshot.schemaFingerprint !== 'string' ||
      !manifest.fingerprints) {
    return refuse('unknown', 'inventory-or-manifest-incomplete');
  }

  if (snapshot.unexpectedObjects.length) {
    return refuse('unknown', 'unexpected-schema-objects');
  }
  if (snapshot.missingRequiredObjects.length) {
    return refuse('unknown', 'required-schema-objects-missing');
  }

  const history = snapshot.migrationHistory;
  const marker = snapshot.baselineMarker ?? null;
  const historyPrefix = exactPrefix(history, manifest.migrationChecksums);

  if (snapshot.objects.length === 0 && history.length === 0 && marker === null) {
    return {
      status: 'empty',
      plan: 'fresh-install',
      steps: [
        'apply-verified-prerequisite-baseline',
        'apply-historical-prisma-migrations',
        'apply-forward-reconciliation-migrations',
      ],
    };
  }

  if (!historyPrefix.valid) {
    return refuse('inconsistent', 'unknown-duplicate-failed-or-out-of-order-migration-history');
  }

  if (marker) {
    const freshMarkerMatches = marker.origin === 'fresh' &&
      marker.baselineId === manifest.baselineId &&
      marker.baselineVersion === manifest.baselineVersion &&
      marker.sha256 === manifest.baselineSha256 &&
      ((marker.verificationStatus === 'pending' && marker.schemaFingerprint === null) ||
        (marker.verificationStatus === 'verified' &&
          marker.schemaFingerprint === snapshot.schemaFingerprint));
    const legacyMarkerMatches = marker.origin === 'legacy' &&
      marker.baselineId === null &&
      marker.baselineVersion === null &&
      marker.sha256 === null &&
      ((marker.verificationStatus === 'pending' && marker.schemaFingerprint === null) ||
        (marker.verificationStatus === 'verified' &&
          marker.schemaFingerprint === snapshot.schemaFingerprint));
    if (!freshMarkerMatches && !legacyMarkerMatches) {
      return refuse('unknown', 'baseline-marker-mismatch');
    }

    if (marker.origin === 'fresh' &&
        marker.verificationStatus === 'pending' &&
        history.length === 0 &&
        snapshot.schemaFingerprint === manifest.fingerprints.prerequisite) {
      return {
        status: 'fresh-baseline-applied',
        plan: 'fresh-install',
        steps: ['apply-historical-prisma-migrations', 'apply-forward-reconciliation-migrations'],
      };
    }

    if (marker.origin === 'fresh' &&
        history.length === SUPPORTED_PRISMA_MIGRATIONS.length &&
        snapshot.schemaFingerprint === manifest.fingerprints.current &&
        snapshot.reconciliationState === 'complete' &&
        snapshot.manualSql?.itemColor === 'verified' &&
        snapshot.manualSql?.userPreferences === 'verified' &&
        marker.verificationStatus === 'verified' &&
        marker.schemaFingerprint === snapshot.schemaFingerprint) {
      return { status: 'verified-fresh-install', plan: 'future-upgrade-only', steps: [] };
    }

    if (marker.origin === 'legacy' &&
        history.length === SUPPORTED_PRISMA_MIGRATIONS.length &&
        manifest.fingerprints.legacyCandidates?.includes(snapshot.schemaFingerprint) &&
        snapshot.reconciliationState === 'complete' &&
        snapshot.manualSql?.itemColor === 'verified' &&
        snapshot.manualSql?.userPreferences === 'verified' &&
        marker.verificationStatus === 'verified' &&
        marker.schemaFingerprint === snapshot.schemaFingerprint) {
      return { status: 'verified-legacy-installation', plan: 'future-upgrade-only', steps: [] };
    }

    return refuse('partial', 'baseline-marker-and-schema-history-do-not-match-a-complete-state');
  }

  if (history.length === SUPPORTED_PRISMA_MIGRATIONS.length) {
    return refuse('inconsistent', 'complete-prisma-history-without-installation-attestation');
  }

  if (history.length === HISTORICAL_PRISMA_MIGRATIONS.length) {
    if (!manifest.fingerprints.legacyCandidates?.includes(snapshot.schemaFingerprint)) {
      return refuse('unknown', 'legacy-schema-fingerprint-not-verified');
    }
    const color = snapshot.manualSql?.itemColor;
    const preferences = snapshot.manualSql?.userPreferences;
    if (!['verified', 'missing'].includes(color) ||
        !['verified', 'missing'].includes(preferences)) {
      return refuse('unknown', 'manual-sql-shape-not-verified');
    }
    return {
      status: 'legacy-needs-forward-reconciliation',
      plan: 'legacy-upgrade',
      steps: FORWARD_RECONCILIATION_MIGRATIONS.map((name) => `apply-${name}`),
    };
  }

  if (history.length > 0) {
    return refuse('partial', 'historical-prisma-migration-chain-incomplete');
  }

  if (snapshot.schemaFingerprint === manifest.fingerprints.prerequisite) {
    return refuse('partial', 'prerequisite-schema-exists-without-valid-baseline-marker');
  }
  return refuse('unknown', 'unrecognized-schema-without-migration-evidence');
}
