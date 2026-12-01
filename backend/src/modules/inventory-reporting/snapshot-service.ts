import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/database.js';
import { calculateReports } from './calculations.js';
import { readSnapshot, type ReportingClient, type ReportingTransactionVerification } from './repository.js';
import { REPORT_SCHEMA_VERSION, REPORT_TIMEZONE, type SnapshotData } from './types.js';

export async function generateReports(options: { includeAdditionEvents?: boolean; includeValuation?: boolean; client?: ReportingClient; onTransactionVerified?: (verification: ReportingTransactionVerification) => void } = {}) {
  const client = options.client ?? prisma;
  const result = await client.$transaction(async (tx) => {
    const data: SnapshotData = await readSnapshot(tx, options.includeAdditionEvents === true, options.includeValuation === true, options.onTransactionVerified);
    const generatedAt = new Date().toISOString();
    const reportDate = new Intl.DateTimeFormat('en-CA', { timeZone: REPORT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(data.snapshotAt));
    return calculateReports(data, { schemaVersion: REPORT_SCHEMA_VERSION, snapshotId: crypto.randomUUID(), snapshotAt: data.snapshotAt, generatedAt, reportDate });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 3_000, timeout: 35_000 });
  return result;
}
