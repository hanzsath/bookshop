import type { CommandMetadata } from './smart-search-types.js';

export const SMART_SEARCH_COMMANDS: readonly CommandMetadata[] = [
  { key: 'amount', description: 'Filter by exact, ranged, or approximate grand total.', examples: ['amount:7154', 'amount:7100-7200', 'amount:~7154', 'amount:7154±20'], category: 'sales' },
  { key: 'subtotal', description: 'Filter by exact or ranged sale subtotal.', examples: ['subtotal:7154', 'subtotal:7100-7200'], category: 'sales' },
  { key: 'packing', description: 'Filter by exact packing charge.', examples: ['packing:20'], category: 'sales' },
  { key: 'barcode', description: 'Find an exact barcode or numeric barcode range.', examples: ['barcode:00125', 'barcode:00100-00200', 'barcode:"ABC-001"'], category: 'mixed' },
  { key: 'student', description: 'Find an exact student number or numeric range.', examples: ['student:00125', 'student:00100-00200'], category: 'mixed' },
  { key: 'name', description: 'Find students by part of their name.', examples: ['name:"Student Name"'], category: 'students' },
  { key: 'company', description: 'Choose all companies or one or more company codes/names.', examples: ['company:all', 'company:ALPHA1', 'company:ALPHA1,ALPHA2'], category: 'mixed' },
  { key: 'bill', description: 'Find a sale by exact sale number.', examples: ['bill:SL-00125'], category: 'sales' },
  { key: 'seller', description: 'Find sales by original creator username.', examples: ['seller:username'], category: 'sales' },
  { key: 'date', description: 'Filter sale creation date in Asia/Colombo.', examples: ['date:2026-12-03', 'date:2026-12-01..2026-12-03'], category: 'sales' },
  { key: 'status', description: 'Filter by sale status or all statuses.', examples: ['status:completed', 'status:all'], category: 'sales' },
  { key: 'duplicate', description: 'Investigate duplicate barcodes or multiple completed sales.', examples: ['duplicate:barcode', 'duplicate:student'], category: 'investigations' },
  { key: 'missing', description: 'Find students missing completed sales or a barcode.', examples: ['missing:sale', 'missing:barcode'], category: 'investigations' },
];

export const COMMAND_BY_KEY = new Map(SMART_SEARCH_COMMANDS.map((item) => [item.key, item]));
