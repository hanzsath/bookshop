export interface UiCommandMetadata {
  key: string;
  description: string;
  example: string;
}

// Presentation-only catalog. Keep these keys aligned with the backend registry.
export const SMART_SEARCH_UI_COMMANDS: readonly UiCommandMetadata[] = [
  { key: 'amount', description: 'Grand total: exact, range, or approximate.', example: 'amount:7154' },
  { key: 'subtotal', description: 'Sale subtotal: exact amount or range.', example: 'subtotal:7154' },
  { key: 'packing', description: 'Exact packing charge.', example: 'packing:20' },
  { key: 'barcode', description: 'Exact barcode or numeric range.', example: 'barcode:00125' },
  { key: 'student', description: 'Exact student number or numeric range.', example: 'student:00125' },
  { key: 'name', description: 'Partial student name.', example: 'name:"Student Name"' },
  { key: 'company', description: 'Company code or name; use all for global scope.', example: 'company:ALPHA1' },
  { key: 'bill', description: 'Exact sale number.', example: 'bill:SL-00125' },
  { key: 'seller', description: 'Original sale creator username.', example: 'seller:username' },
  { key: 'status', description: 'Sale status.', example: 'status:completed' },
  { key: 'date', description: 'Creation date in Asia/Colombo.', example: 'date:2026-12-03' },
];

export const SMART_SEARCH_INVESTIGATION_COMMANDS: readonly UiCommandMetadata[] = [
  { key: 'duplicate', description: 'Investigation · find repeated barcode assignments or multiple completed sales.', example: 'duplicate:barcode' },
  { key: 'missing', description: 'Investigation · find students without completed sales or without a barcode.', example: 'missing:sale' },
];

const COMMAND_KEYS = new Set([
  ...SMART_SEARCH_UI_COMMANDS.map(({ key }) => key),
  ...SMART_SEARCH_INVESTIGATION_COMMANDS.map(({ key }) => key),
]);

export type UiSearchMode = 'empty' | 'ordinary' | 'smart';

export function detectUiSearchMode(input: string, role?: string | null): UiSearchMode {
  if (!input.trim()) return 'empty';
  const first = input.trimStart().split(/\s/, 1)[0];
  const separator = first.indexOf(':');
  if (separator <= 0 || role !== 'superadmin') return 'ordinary';
  return COMMAND_KEYS.has(first.slice(0, separator).toLowerCase()) ? 'smart' : 'ordinary';
}

export interface UiCommandToken {
  key: string;
  value: string;
  raw: string;
}

export interface UiCommandTokenization {
  tokens: UiCommandToken[];
  error?: string;
}

/** Small display/removal tokenizer, not a second semantic parser. */
export function tokenizeUiCommands(input: string): UiCommandTokenization {
  if (input.length > 512) return { tokens: [], error: 'Search commands may contain at most 512 characters.' };
  const tokens: UiCommandToken[] = [];
  let index = 0;
  while (index < input.length) {
    while (/\s/.test(input[index] ?? '') && index < input.length) index++;
    if (index >= input.length) break;
    const start = index;
    while (index < input.length && input[index] !== ':' && !/\s/.test(input[index])) index++;
    if (input[index] !== ':') return { tokens, error: 'Use command:value for every Smart Search term.' };
    const key = input.slice(start, index).toLowerCase();
    if (!COMMAND_KEYS.has(key)) return { tokens, error: `Unknown command “${key}”.` };
    index++;
    if (index >= input.length || /\s/.test(input[index])) return { tokens, error: `Add a value after ${key}:.` };
    const valueStart = index;
    let value = '';
    if (input[index] === '"') {
      index++;
      let closed = false;
      while (index < input.length) {
        const char = input[index++];
        if (char === '"') { closed = true; break; }
        if (char === '\\') {
          const next = input[index++];
          if (next !== '"' && next !== '\\') return { tokens, error: 'Inside quotes, only \\" and \\\\ escapes are supported.' };
          value += next;
        } else value += char;
      }
      if (!closed) return { tokens, error: 'Close the quoted command value.' };
      if (index < input.length && !/\s/.test(input[index])) return { tokens, error: 'Add a space after the closing quote.' };
    } else {
      while (index < input.length && !/\s/.test(input[index])) index++;
      value = input.slice(valueStart, index);
    }
    if (!value) return { tokens, error: `Add a value after ${key}:.` };
    tokens.push({ key, value, raw: input.slice(start, index) });
  }
  if (tokens.length > 12) return { tokens, error: 'Use no more than 12 commands.' };
  const seen = new Set<string>();
  for (const token of tokens) {
    if (seen.has(token.key)) return { tokens, error: `Use ${token.key}: only once.` };
    seen.add(token.key);
  }
  return { tokens };
}

export function removeUiCommand(input: string, indexToRemove: number): string {
  const parsed = tokenizeUiCommands(input);
  if (parsed.error) return input;
  return parsed.tokens.filter((_, index) => index !== indexToRemove).map(({ raw }) => raw).join(' ');
}

export interface UiAutocompleteSuggestion {
  value: string;
  label: string;
  description: string;
  kind: 'command' | 'value' | 'investigation';
}

export function getUiSuggestions(
  input: string,
  companies: readonly { code: string; name: string }[],
): UiAutocompleteSuggestion[] {
  const segment = input.match(/(?:^|\s)([^\s]*)$/)?.[1] ?? '';
  const separator = segment.indexOf(':');
  if (separator < 0) {
    const prefix = segment.toLowerCase();
    return [...SMART_SEARCH_UI_COMMANDS, ...SMART_SEARCH_INVESTIGATION_COMMANDS]
      .filter(({ key }) => key.startsWith(prefix))
      .map(({ key, description, example }) => ({ value: `${key}:`, label: `${key}:`, description: `${description} Example: ${example}`, kind: ['duplicate', 'missing'].includes(key) ? 'investigation' as const : 'command' as const }));
  }
  const key = segment.slice(0, separator).toLowerCase();
  const valuePrefix = segment.slice(separator + 1).replace(/^"/, '').toLowerCase();
  if (key === 'duplicate') return ['barcode', 'student']
    .filter((value) => value.startsWith(valuePrefix) && value !== valuePrefix)
    .map((value) => ({ value: `${key}:${value}`, label: value, description: value === 'barcode' ? 'Find identical nonempty barcodes on distinct students.' : 'Find students with multiple completed sales.', kind: 'value' }));
  if (key === 'missing') return ['sale', 'barcode']
    .filter((value) => value.startsWith(valuePrefix) && value !== valuePrefix)
    .map((value) => ({ value: `${key}:${value}`, label: value, description: value === 'sale' ? 'Find active students without completed sales.' : 'Find active students without a barcode.', kind: 'value' }));
  if (key === 'status') {
    return ['completed', 'draft', 'void', 'all']
      .filter((value) => value.startsWith(valuePrefix) && value !== valuePrefix)
      .map((value) => ({ value: `${key}:${value}`, label: value, description: 'Sale status', kind: 'value' }));
  }
  if (key === 'company') {
    if (valuePrefix === 'all' || companies.some(({ code }) => code.toLowerCase() === valuePrefix)) return [];
    const companySuggestions = companies
      .filter(({ code, name }) => `${code} ${name}`.toLowerCase().includes(valuePrefix))
      .slice(0, 6)
      .map(({ code, name }) => ({ value: `${key}:${code}`, label: code, description: name, kind: 'value' as const }));
    if ('all'.startsWith(valuePrefix)) companySuggestions.unshift({ value: 'company:all', label: 'all', description: 'Search all companies', kind: 'value' });
    return companySuggestions;
  }
  return [];
}

export function completeUiSuggestion(input: string, suggestion: string): string {
  let start = input.length;
  while (start > 0 && !/\s/.test(input[start - 1])) start--;
  return `${input.slice(0, start)}${suggestion}`;
}

export function formatExactLkr(amount: string): string {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) return `Rs ${amount}`;
  const whole = match[1].replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `Rs ${whole}.${(match[2] ?? '').padEnd(2, '0')}`;
}

export function formatColomboDate(value: string): string {
  return new Intl.DateTimeFormat('en-LK', {
    dateStyle: 'medium',
    timeZone: 'Asia/Colombo',
  }).format(new Date(value));
}

export function buildSmartSearchUrl(query: string, page = 1, limit = 25, extra: { groupId?: string; memberPage?: number; memberLimit?: number } = {}): string {
  const params = new URLSearchParams({ q: query, page: String(page), limit: String(limit) });
  if (extra.groupId) params.set('groupId', extra.groupId);
  if (extra.memberPage) params.set('memberPage', String(extra.memberPage));
  if (extra.memberLimit) params.set('memberLimit', String(extra.memberLimit));
  return `/search/smart?${params.toString()}`;
}
