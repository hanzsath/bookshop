export type SaleStatus = 'completed' | 'draft' | 'void';

export type SearchFilter =
  | { kind: 'amount' | 'subtotal' | 'packing'; operator: 'exact'; value: string }
  | { kind: 'amount' | 'subtotal'; operator: 'range'; min: string; max: string }
  | { kind: 'amount'; operator: 'approx'; value: string; tolerance: string }
  | { kind: 'barcode' | 'student'; operator: 'exact'; value: string; quoted: boolean }
  | { kind: 'barcode' | 'student'; operator: 'numericRange'; min: string; max: string }
  | { kind: 'name'; operator: 'contains'; value: string }
  | { kind: 'company'; operator: 'all' }
  | { kind: 'company'; operator: 'codesOrPartial'; values: string[] }
  | { kind: 'bill' | 'seller'; operator: 'exact'; value: string }
  | { kind: 'status'; value: SaleStatus | 'all' }
  | { kind: 'date'; operator: 'day'; start: string; endExclusive: string }
  | { kind: 'date'; operator: 'range'; start: string; endInclusive: string; endExclusive: string }
  | { kind: 'duplicate'; target: 'barcode' | 'student' }
  | { kind: 'missing'; target: 'sale' | 'barcode' };

export type SearchCategory = 'sales' | 'students' | 'investigations' | 'mixed';
export type SearchMode = 'empty' | 'ordinary' | 'smart' | 'invalid-smart';

export interface SearchValidationError {
  code: string;
  message: string;
  command?: string;
  position?: number;
}

export interface CommandMetadata {
  key: string;
  description: string;
  examples: string[];
  category: SearchCategory;
}

export interface SmartSearchParseResult {
  mode: SearchMode;
  filters: SearchFilter[];
  category: SearchCategory | null;
  errors: SearchValidationError[];
  commands: CommandMetadata[];
}

export interface SmartSearchAccessContext {
  role: string | null | undefined;
}
