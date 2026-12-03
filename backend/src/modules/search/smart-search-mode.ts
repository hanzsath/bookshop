import { COMMAND_BY_KEY } from './smart-search-command-registry.js';
import type { SearchMode } from './smart-search-types.js';

export function detectSearchMode(input: string, role?: string | null): SearchMode {
  if (!input.trim()) return 'empty';
  const first = input.trimStart().split(/\s/, 1)[0];
  const separator = first.indexOf(':');
  if (separator <= 0) return 'ordinary';
  const key = first.slice(0, separator).toLowerCase();
  // A colon is common in opaque identifiers. Only a registered key opts into commands.
  if (!COMMAND_BY_KEY.has(key)) return 'ordinary';
  if (role !== 'superadmin') return 'ordinary';
  return 'smart';
}
