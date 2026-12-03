import { COMMAND_BY_KEY, SMART_SEARCH_COMMANDS } from './smart-search-command-registry.js';
import { SMART_SEARCH_LIMITS, SMART_SEARCH_DEFAULTS } from './smart-search-limits.js';
import { detectSearchMode } from './smart-search-mode.js';
import type {
  SearchCategory, SearchFilter, SearchValidationError, SmartSearchParseResult,
} from './smart-search-types.js';

interface Token { key: string; value: string; quoted: boolean; position: number }
const STATUS = new Set(['all', 'completed', 'draft', 'void']);
const INVESTIGATION_KEYS = new Set(['duplicate', 'missing']);
const SALE_ONLY_KEYS = new Set(['amount', 'subtotal', 'packing', 'bill', 'seller', 'date', 'status']);
const ID_KEYS = new Set(['barcode', 'student']);

function err(code: string, message: string, command?: string, position?: number): SearchValidationError {
  return { code, message, ...(command ? { command } : {}), ...(position !== undefined ? { position } : {}) };
}

function tokenize(input: string): { tokens: Token[]; errors: SearchValidationError[] } {
  const tokens: Token[] = [];
  const errors: SearchValidationError[] = [];
  let i = 0;
  while (i < input.length) {
    while (/\s/.test(input[i] ?? '') && i < input.length) i++;
    if (i >= input.length) break;
    const position = i;
    const keyStart = i;
    while (i < input.length && input[i] !== ':' && !/\s/.test(input[i])) i++;
    if (input[i] !== ':') {
      errors.push(err('MIXED_PLAIN_TEXT', 'Use command:value syntax for every Smart Search term.', undefined, position));
      while (i < input.length && !/\s/.test(input[i])) i++;
      continue;
    }
    const key = input.slice(keyStart, i).toLowerCase();
    i++;
    if (!key) {
      errors.push(err('MISSING_COMMAND', 'A command name is required before “:”.', undefined, position));
      continue;
    }
    if (i >= input.length || /\s/.test(input[i])) {
      errors.push(err('MISSING_VALUE', `Add a value after ${key}:.`, key, position));
      continue;
    }
    let value = '';
    let quoted = false;
    if (input[i] === '"') {
      quoted = true;
      i++;
      let closed = false;
      while (i < input.length) {
        const char = input[i++];
        if (char === '"') { closed = true; break; }
        if (char === '\\') {
          const next = input[i++];
          if (next !== '"' && next !== '\\') {
            errors.push(err('INVALID_ESCAPE', 'Inside quotes, only \\" and \\\\ escapes are supported.', key, i - 2));
            if (next !== undefined) value += next;
            continue;
          }
          value += next;
        } else value += char;
      }
      if (!closed) errors.push(err('MALFORMED_QUOTES', `The quoted value for ${key} is not closed.`, key, position));
      if (i < input.length && !/\s/.test(input[i])) {
        errors.push(err('TRAILING_QUOTED_TEXT', 'Add whitespace after a quoted value.', key, i));
        while (i < input.length && !/\s/.test(input[i])) value += input[i++];
      }
    } else {
      const start = i;
      while (i < input.length && !/\s/.test(input[i])) i++;
      value = input.slice(start, i);
    }
    if (!value) errors.push(err('MISSING_VALUE', `Add a nonempty value after ${key}:.`, key, position));
    tokens.push({ key, value, quoted, position });
  }
  return { tokens, errors };
}

function parseMoney(value: string, key: string, position: number, errors: SearchValidationError[]): string | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  const significantWhole = match?.[1].replace(/^0+(?=\d)/, '') ?? '';
  if (!match || significantWhole.length > SMART_SEARCH_LIMITS.decimalIntegerDigits) {
    errors.push(err('INVALID_AMOUNT', 'Enter a nonnegative amount with up to 10 integer digits and 2 decimal places.', key, position));
    return null;
  }
  return `${significantWhole}.${(match[2] ?? '').padEnd(2, '0')}`;
}

function moneyCents(value: string): bigint {
  const [whole, fraction] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction);
}

const MAX_MONEY_CENTS = 999_999_999_999n;

function parseFinancial(token: Token, errors: SearchValidationError[]): SearchFilter | null {
  const { key, value, position } = token;
  if (key === 'amount' && value.startsWith('~')) {
    const amount = parseMoney(value.slice(1), key, position, errors);
    if (!amount) return null;
    const cents = moneyCents(amount);
    const tolerance = SMART_SEARCH_DEFAULTS.approximateAmountTolerance;
    if (cents - moneyCents(tolerance) < 0n || cents + moneyCents(tolerance) > MAX_MONEY_CENTS) {
      errors.push(err('APPROXIMATION_OUT_OF_RANGE', 'The approximate range exceeds supported monetary limits.', key, position));
      return null;
    }
    return { kind: 'amount', operator: 'approx', value: amount, tolerance };
  }
  if (key === 'amount' && value.includes('±')) {
    const parts = value.split('±');
    if (parts.length !== 2) {
      errors.push(err('INVALID_APPROXIMATION', 'Use amount:value±tolerance.', key, position));
      return null;
    }
    const amount = parseMoney(parts[0], key, position, errors);
    const tolerance = parseMoney(parts[1], key, position, errors);
    if (!amount || !tolerance) return null;
    const center = moneyCents(amount);
    const delta = moneyCents(tolerance);
    if (center - delta < 0n || center + delta > MAX_MONEY_CENTS) {
      errors.push(err('APPROXIMATION_OUT_OF_RANGE', 'The approximate range exceeds supported monetary limits.', key, position));
      return null;
    }
    return { kind: 'amount', operator: 'approx', value: amount, tolerance };
  }
  const range = /^(.+)-(.+)$/.exec(value);
  if ((key === 'amount' || key === 'subtotal') && range) {
    const min = parseMoney(range[1], key, position, errors);
    const max = parseMoney(range[2], key, position, errors);
    if (!min || !max) return null;
    if (moneyCents(min) > moneyCents(max)) {
      errors.push(err('REVERSED_RANGE', 'The range start must not exceed its end.', key, position));
      return null;
    }
    return { kind: key, operator: 'range', min, max };
  }
  const exact = parseMoney(value, key, position, errors);
  return exact ? { kind: key as 'amount' | 'subtotal' | 'packing', operator: 'exact', value: exact } : null;
}

function compareDigits(a: string, b: string): number {
  const left = a.replace(/^0+(?=\d)/, '');
  const right = b.replace(/^0+(?=\d)/, '');
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  return left < right ? -1 : left > right ? 1 : 0;
}

function parseIdentifier(token: Token, errors: SearchValidationError[]): SearchFilter | null {
  const { key, value, quoted, position } = token;
  const identifierKind = key as 'barcode' | 'student';
  const limit = key === 'barcode' ? SMART_SEARCH_LIMITS.barcodeLength : SMART_SEARCH_LIMITS.studentNumberLength;
  if (value.length > limit) {
    errors.push(err('VALUE_TOO_LONG', `${key} values may contain at most ${limit} characters.`, key, position));
    return null;
  }
  if (!value.trim() || /[\u0000-\u001f\u007f]/.test(value)) {
    errors.push(err('INVALID_IDENTIFIER', `${key} must be a nonempty identifier without control characters.`, key, position));
    return null;
  }
  const range = !quoted ? /^(\d+)-(\d+)$/.exec(value) : null;
  if (range) {
    if (range[1].length > limit || range[2].length > limit) {
      errors.push(err('VALUE_TOO_LONG', `${key} range endpoints may contain at most ${limit} digits.`, key, position));
      return null;
    }
    if (compareDigits(range[1], range[2]) > 0) {
      errors.push(err('REVERSED_RANGE', 'The numeric range start must not exceed its end.', key, position));
      return null;
    }
    return { kind: identifierKind, operator: 'numericRange', min: range[1], max: range[2] };
  }
  return { kind: identifierKind, operator: 'exact', value, quoted };
}

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || Number(match[1]) < 1) return false;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toISOString().slice(0, 10) === value;
}

function nextCalendarDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().replace(/T.*$/, '');
}

function parseToken(token: Token, errors: SearchValidationError[]): SearchFilter | null {
  const { key, value, position } = token;
  if (!COMMAND_BY_KEY.has(key)) {
    errors.push(err('UNKNOWN_COMMAND', `Unknown command “${key}”.`, key, position));
    return null;
  }
  if (['amount', 'subtotal', 'packing'].includes(key)) return parseFinancial(token, errors);
  if (ID_KEYS.has(key)) return parseIdentifier(token, errors);
  if (key === 'name') {
    if (value.length > SMART_SEARCH_LIMITS.studentNameLength) errors.push(err('VALUE_TOO_LONG', 'Student names may contain at most 200 characters.', key, position));
    if (value.trim().length < 2) errors.push(err('VALUE_TOO_SHORT', 'Enter at least 2 characters for a name search.', key, position));
    return value.length >= 2 && value.length <= SMART_SEARCH_LIMITS.studentNameLength ? { kind: 'name', operator: 'contains', value } : null;
  }
  if (key === 'company') {
    if (value.toLowerCase() === 'all') return { kind: 'company', operator: 'all' };
    const values = value.split(',');
    if (values.length > SMART_SEARCH_LIMITS.companyValues) errors.push(err('TOO_MANY_COMPANIES', 'Choose no more than 10 company values.', key, position));
    if (values.some((item) => !item || item.length > 120 || !/^[\p{L}\p{N}_. -]+$/u.test(item))) {
      errors.push(err('INVALID_COMPANY_VALUE', 'Company values must be nonempty names or codes without quotes or control characters.', key, position));
      return null;
    }
    if (values.some((item) => item.toLowerCase() === 'all')) {
      errors.push(err('COMPANY_ALL_CONFLICT', 'company:all cannot be combined with company values.', key, position));
      return null;
    }
    const normalized = values.map((item) => item.trim());
    if (new Set(normalized.map((item) => item.toLowerCase())).size !== normalized.length) {
      errors.push(err('DUPLICATE_COMPANY_VALUE', 'Company values must be unique.', key, position));
      return null;
    }
    return { kind: 'company', operator: 'codesOrPartial', values: normalized };
  }
  if (key === 'bill' || key === 'seller') {
    const limit = key === 'bill' ? SMART_SEARCH_LIMITS.saleNumberLength : SMART_SEARCH_LIMITS.sellerUsernameLength;
    if (value.length > limit) errors.push(err('VALUE_TOO_LONG', `${key} values may contain at most ${limit} characters.`, key, position));
    if (!value.trim() || value.length > limit || /[\u0000-\u001f\u007f]/.test(value)) return null;
    return { kind: key, operator: 'exact', value };
  }
  if (key === 'status') {
    const status = value.toLowerCase();
    if (!STATUS.has(status)) {
      errors.push(err('INVALID_STATUS', 'Use status:all, status:completed, status:draft, or status:void.', key, position));
      return null;
    }
    return { kind: 'status', value: status as 'all' | 'completed' | 'draft' | 'void' };
  }
  if (key === 'date') {
    if (value.includes('..')) {
      const parts = value.split('..');
      if (parts.length !== 2 || !validDate(parts[0]) || !validDate(parts[1])) {
        errors.push(err('INVALID_DATE', 'Use real calendar dates in YYYY-MM-DD..YYYY-MM-DD form.', key, position));
        return null;
      }
      if (parts[0] > parts[1]) {
        errors.push(err('REVERSED_RANGE', 'The start date must not be after the end date.', key, position));
        return null;
      }
      return { kind: 'date', operator: 'range', start: parts[0], endInclusive: parts[1], endExclusive: nextCalendarDay(parts[1]) };
    }
    if (!validDate(value)) {
      errors.push(err('INVALID_DATE', 'Use a real calendar date in YYYY-MM-DD form.', key, position));
      return null;
    }
    return { kind: 'date', operator: 'day', start: value, endExclusive: nextCalendarDay(value) };
  }
  if (key === 'duplicate') {
    if (value === 'barcode' || value === 'student') return { kind: 'duplicate', target: value };
    errors.push(err('INVALID_INVESTIGATION', 'Use duplicate:barcode or duplicate:student.', key, position));
    return null;
  }
  if (key === 'missing') {
    if (value === 'sale' || value === 'barcode') return { kind: 'missing', target: value };
    errors.push(err('INVALID_INVESTIGATION', 'Use missing:sale or missing:barcode.', key, position));
    return null;
  }
  return null;
}

function classify(filters: SearchFilter[]): SearchCategory {
  const categories = new Set<SearchCategory>();
  for (const filter of filters) {
    if (filter.kind === 'company') continue;
    if (filter.kind === 'duplicate' || filter.kind === 'missing') categories.add('investigations');
    else if (filter.kind === 'name') categories.add('students');
    else if (filter.kind === 'barcode' || filter.kind === 'student') categories.add('students');
    else categories.add('sales');
  }
  if (!categories.size) return 'sales';
  if (categories.size > 1) return 'mixed';
  return [...categories][0];
}

function validateCompatibility(tokens: Token[], errors: SearchValidationError[]): void {
  const keys = new Set(tokens.map(({ key }) => key));
  const hasInvestigation = [...keys].some((key) => INVESTIGATION_KEYS.has(key));
  if (!hasInvestigation) return;
  const incompatible = [...keys].filter((key) => SALE_ONLY_KEYS.has(key) || ID_KEYS.has(key));
  if (incompatible.length) {
    errors.push(err('INCOMPATIBLE_FILTERS', `Investigation commands cannot be combined with sale or identifier filters: ${incompatible.join(', ')}.`, undefined, tokens.find(({ key }) => INVESTIGATION_KEYS.has(key))?.position));
  }
  if (keys.has('duplicate') && keys.has('missing')) {
    errors.push(err('INCOMPATIBLE_INVESTIGATIONS', 'Choose one investigation command at a time.', undefined, tokens.find(({ key }) => key === 'missing')?.position));
  }
}

export function parseSmartSearch(input: string, role: string | null | undefined): SmartSearchParseResult {
  const initialMode = detectSearchMode(input, role);
  if (initialMode === 'empty') return { mode: 'empty', filters: [], category: null, errors: [], commands: SMART_SEARCH_COMMANDS.slice() };
  if (initialMode === 'ordinary') return { mode: 'ordinary', filters: [], category: null, errors: [], commands: SMART_SEARCH_COMMANDS.slice() };
  const errors: SearchValidationError[] = [];
  if (input.length > SMART_SEARCH_LIMITS.inputLength) {
    errors.push(err('INPUT_TOO_LONG', `Smart Search is limited to ${SMART_SEARCH_LIMITS.inputLength} characters.`));
    return { mode: 'invalid-smart', filters: [], category: null, errors, commands: SMART_SEARCH_COMMANDS.slice() };
  }
  const tokenized = tokenize(input.trim());
  errors.push(...tokenized.errors);
  if (tokenized.tokens.length > SMART_SEARCH_LIMITS.commands) {
    errors.push(err('TOO_MANY_COMMANDS', `Use no more than ${SMART_SEARCH_LIMITS.commands} commands.`));
  }
  const seen = new Set<string>();
  for (const token of tokenized.tokens) {
    if (seen.has(token.key)) errors.push(err('REPEATED_COMMAND', `Use ${token.key}: only once.`, token.key, token.position));
    seen.add(token.key);
  }
  validateCompatibility(tokenized.tokens, errors);
  const filters = tokenized.tokens.flatMap((token) => {
    const before = errors.length;
    const filter = parseToken(token, errors);
    return filter && errors.length === before ? [filter] : [];
  });
  if (!tokenized.tokens.length) errors.push(err('NO_COMMANDS', 'Enter one or more command:value filters.'));
  return {
    mode: errors.length ? 'invalid-smart' : 'smart',
    filters: errors.length ? [] : filters,
    category: errors.length ? null : classify(filters),
    errors,
    commands: SMART_SEARCH_COMMANDS.slice(),
  };
}

export { SMART_SEARCH_COMMANDS };
