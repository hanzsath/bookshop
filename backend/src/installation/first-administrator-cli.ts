import { EventEmitter } from 'node:events';
import readline from 'node:readline';
import { createInterface } from 'node:readline/promises';
import type { Writable } from 'node:stream';
import {
  FirstSuperadminInputSchema,
  type FirstSuperadminInput,
} from '../modules/users/user-rules.js';
import {
  createFirstSuperadmin,
  FirstAdministratorError,
  type FirstAdministratorResult,
  type FirstAdministratorServiceOptions,
} from './first-administrator-service.js';
import { checkFirstAdministratorEligibility } from './first-administrator-service.js';

export class SetupCancelledError extends Error {
  constructor() {
    super('Setup was cancelled.');
    this.name = 'SetupCancelledError';
  }
}

export class NonInteractiveSetupError extends Error {
  constructor() {
    super('First-administrator setup requires an interactive terminal.');
    this.name = 'NonInteractiveSetupError';
  }
}

export interface KeypressInput extends EventEmitter {
  isTTY?: boolean;
  isRaw?: boolean;
  setRawMode?(mode: boolean): this;
  resume(): this;
}

export async function readHiddenInput(
  input: KeypressInput,
  output: Pick<Writable, 'write'>,
  prompt: string,
): Promise<string> {
  if (!input.isTTY || typeof input.setRawMode !== 'function') throw new NonInteractiveSetupError();
  const previousRawMode = Boolean(input.isRaw);
  output.write(prompt);
  readline.emitKeypressEvents(input as NodeJS.ReadableStream);

  let value = '';
  let settled = false;
  let resolveLine!: (value: string) => void;
  let rejectLine!: (error: Error) => void;
  const result = new Promise<string>((resolve, reject) => {
    resolveLine = resolve;
    rejectLine = reject;
  });
  const finish = (error?: Error) => {
    if (settled) return;
    settled = true;
    if (error) rejectLine(error);
    else resolveLine(value);
  };
  const onKeypress = (chunk: string, key: { name?: string; ctrl?: boolean }) => {
    if (key?.ctrl && key.name === 'c') return finish(new SetupCancelledError());
    if (key?.ctrl && key.name === 'd') return finish(new SetupCancelledError());
    if (key?.name === 'return' || key?.name === 'enter') return finish();
    if (key?.name === 'backspace' || key?.name === 'delete') {
      value = value.slice(0, -1);
      return;
    }
    if (chunk && !key?.ctrl && chunk >= ' ') value += chunk;
  };
  const onEnd = () => finish(new SetupCancelledError());
  const onSignal = () => finish(new SetupCancelledError());
  let rawModeEnabled = false;
  try {
    try {
      input.setRawMode(true);
      rawModeEnabled = true;
    } catch (error) {
      try { input.setRawMode(previousRawMode); } catch { /* preserve original terminal error */ }
      throw error;
    }
    input.resume();
    input.on('keypress', onKeypress);
    input.once('end', onEnd);
    input.once('close', onEnd);
    process.once('SIGINT', onSignal);
    return await result;
  } finally {
    input.off('keypress', onKeypress);
    input.off('end', onEnd);
    input.off('close', onEnd);
    process.off('SIGINT', onSignal);
    try {
      if (rawModeEnabled) input.setRawMode(previousRawMode);
    } finally {
      output.write('\n');
    }
  }
}

export interface FirstAdministratorPrompts {
  assertInteractive(): void;
  showIntro(): void;
  ask(prompt: string): Promise<string>;
  askSecret(prompt: string): Promise<string>;
  showSummary(summary: { username: string; displayName: string; email: string | null }): void;
  showSuccess(account: FirstAdministratorResult): void;
  confirm(prompt: string, defaultValue: false): Promise<boolean>;
}

export class NodeFirstAdministratorPrompts implements FirstAdministratorPrompts {
  constructor(
    private readonly input: NodeJS.ReadStream = process.stdin,
    private readonly output: NodeJS.WriteStream = process.stdout,
  ) {}

  assertInteractive() {
    if (!this.input.isTTY || !this.output.isTTY) throw new NonInteractiveSetupError();
  }

  showIntro() {
    this.output.write('Bookshop Management — First Superadmin Setup\n');
    this.output.write('This creates the first administrator for a verified fresh installation.\n\n');
  }

  async ask(prompt: string): Promise<string> {
    this.assertInteractive();
    const rl = createInterface({ input: this.input, output: this.output });
    const onSigint = () => rl.close();
    rl.once('SIGINT', onSigint);
    try {
      return await rl.question(prompt);
    } catch {
      throw new SetupCancelledError();
    } finally {
      rl.off('SIGINT', onSigint);
      rl.close();
    }
  }

  async askSecret(prompt: string): Promise<string> {
    this.assertInteractive();
    return readHiddenInput(this.input, this.output, prompt);
  }

  showSummary(summary: { username: string; displayName: string; email: string | null }) {
    this.output.write('\nFirst superadmin account to create:\n');
    this.output.write(`  Username: ${summary.username}\n`);
    this.output.write(`  Name: ${summary.displayName}\n`);
    if (summary.email) this.output.write(`  Email: ${summary.email}\n`);
    this.output.write('  Role: superadmin\n');
  }

  showSuccess(account: FirstAdministratorResult) {
    this.output.write(`\nFirst superadmin account created for ${account.username}.\n`);
    this.output.write('Sign in through the existing login page. No session was created during setup.\n');
  }

  async confirm(prompt: string, _defaultValue: false): Promise<boolean> {
    const answer = await this.ask(`${prompt} [y/N]: `);
    return answer.trim().toLowerCase() === 'y';
  }
}

export type FirstAdministratorCliResult =
  | { status: 'cancelled' }
  | { status: 'ineligible'; reason: string }
  | { status: 'created'; account: FirstAdministratorResult };

export async function runFirstAdministratorSetup(
  prompts: FirstAdministratorPrompts,
  service: FirstAdministratorServiceOptions,
): Promise<FirstAdministratorCliResult> {
  prompts.assertInteractive();
  prompts.showIntro();
  try {
    const eligibility = await checkFirstAdministratorEligibility(service);
    if (!eligibility.eligible) return { status: 'ineligible', reason: eligibility.code };

    const username = await prompts.ask('Username: ');
    const displayName = await prompts.ask('Full name: ');
    const email = await prompts.ask('Email (optional): ');
    const password = await prompts.askSecret('Password: ');
    const confirmation = await prompts.askSecret('Confirm password: ');
    const parsed = FirstSuperadminInputSchema.safeParse({ username, displayName, email, password });
    if (!parsed.success || password !== confirmation) throw new FirstAdministratorError('invalid-input');

    const accountInput: FirstSuperadminInput = parsed.data;
    prompts.showSummary({
      username: accountInput.username,
      displayName: accountInput.displayName,
      email: accountInput.email || null,
    });
    if (!await prompts.confirm('Create this superadmin account?', false)) return { status: 'cancelled' };

    const account = await createFirstSuperadmin(service, accountInput);
    try { prompts.showSuccess(account); } catch { /* transaction is already committed; return its success result */ }
    return { status: 'created', account };
  } catch (error) {
    if (error instanceof SetupCancelledError) return { status: 'cancelled' };
    if (error instanceof FirstAdministratorError || error instanceof NonInteractiveSetupError) throw error;
    throw new FirstAdministratorError('setup-failed');
  }
}
