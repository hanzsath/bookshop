import { randomUUID } from 'node:crypto';
import { createWriteStream, type WriteStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NextFunction, RequestHandler, Response } from 'express';
import type { AuthRequest } from '../../middleware/authenticate.js';
import {
  assertHandOverFinancialAccess,
  handOverFilename,
  type HandOverInput,
  type HandOverReport,
} from './hand-over-items.js';
import { writeHandOverWorkbook } from './hand-over-items-workbook.js';

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type HandOverCompanyContext = {
  company: { id: string; code: string; name: string };
  canViewFinance: boolean;
};

export interface HandOverDownloadDependencies {
  loadCompanyContext(req: AuthRequest, companyId: string): Promise<HandOverCompanyContext>;
  loadSnapshot(input: HandOverInput): Promise<{ report: HandOverReport; businessName: string }>;
  writeWorkbook?: typeof writeHandOverWorkbook;
}

function setDiagnostics(error: unknown, requestId: string, stage: string): Error {
  const diagnosticError = error instanceof Error ? error : new Error('Hand Over Items export failed');
  Object.assign(diagnosticError, { diagnosticRequestId: requestId, diagnosticStage: stage });
  return diagnosticError;
}

export function createHandOverDownloadHandler(dependencies: HandOverDownloadDependencies): RequestHandler {
  const writeWorkbook = dependencies.writeWorkbook ?? writeHandOverWorkbook;
  return (request, response, next) => {
    void handle(request as AuthRequest, response, next, dependencies, writeWorkbook);
  };
}

async function handle(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
  dependencies: HandOverDownloadDependencies,
  writeWorkbook: typeof writeHandOverWorkbook,
): Promise<void> {
  const requestId = randomUUID();
  const input = req.body as HandOverInput;
  let stage = 'company authorization';
  let directory: string | undefined;
  let output: WriteStream | undefined;
  let outputError: Error | undefined;
  const generatedAt = new Date();
  res.setHeader('X-Request-ID', requestId);
  res.setHeader('Cache-Control', 'no-store, private');

  try {
    const context = await dependencies.loadCompanyContext(req, input.companyId);
    assertHandOverFinancialAccess(context.canViewFinance);

    stage = 'database aggregation';
    const snapshot = await dependencies.loadSnapshot(input);
    stage = 'temporary workbook setup';
    directory = await mkdtemp(join(tmpdir(), 'bookshop-hand-over-'));
    const file = join(directory, 'hand-over-items.xlsx');
    output = createWriteStream(file, { flags: 'wx', mode: 0o600 });
    output.on('error', (error) => { outputError = error; });

    stage = 'workbook generation';
    await writeWorkbook(
      output,
      input,
      snapshot.report,
      snapshot.businessName,
      context.company.name,
      generatedAt,
    );
    if (outputError) throw outputError;

    stage = 'workbook file flush';
    await finished(output);
    if (outputError) throw outputError;

    stage = 'HTTP file response';
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    const filename = handOverFilename(context.company.name, generatedAt);
    await new Promise<void>((resolve, reject) => {
      res.download(file, filename, (error) => error ? reject(error) : resolve());
    });
  } catch (error) {
    next(setDiagnostics(error, requestId, stage));
  } finally {
    if (output && !output.closed) {
      output.destroy();
      await finished(output).catch(() => undefined);
    }
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
