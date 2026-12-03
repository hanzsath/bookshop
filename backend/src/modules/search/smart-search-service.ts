import { parseSmartSearch } from './smart-search-parser.js';
import { colomboMidnightUtc } from './smart-search-date.js';
import type { SearchFilter, SearchValidationError } from './smart-search-types.js';

export interface SmartCompany {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface SmartSearchRecord {
  type: 'sale' | 'student';
  id: string;
  [key: string]: unknown;
}

export interface SearchPage {
  rows: SmartSearchRecord[];
  hasMore: boolean;
}

export interface InvestigationGroup {
  id: string;
  category: 'duplicateBarcode' | 'multipleCompletedSales' | 'missingSale' | 'missingBarcode';
  title: string;
  summary: Record<string, unknown>;
  members: Record<string, unknown>[];
  memberPagination: { page: number; limit: number; hasMore: boolean };
}
export interface InvestigationPage { groups: InvestigationGroup[]; hasMore: boolean }

export interface SmartSearchCriteria {
  filters: SearchFilter[];
  companyIds: string[] | null;
  offset: number;
  limit: number;
}

export interface SmartSearchRepository {
  findCompanyByExactCode(value: string): Promise<SmartCompany[]>;
  findCompaniesByExactName(value: string): Promise<SmartCompany[]>;
  findCompaniesByPartial(value: string): Promise<SmartCompany[]>;
  searchSales(criteria: SmartSearchCriteria): Promise<SearchPage>;
  searchStudents(criteria: SmartSearchCriteria): Promise<SearchPage>;
  investigate(criteria: SmartSearchCriteria, filter: Extract<SearchFilter, { kind: 'duplicate' | 'missing' }>, memberPage: number, memberLimit: number, groupId?: string): Promise<InvestigationPage>;
}

export interface SmartSearchRequest {
  query: string;
  page: number;
  limit: number;
  role: string;
  groupId?: string;
  memberPage?: number;
  memberLimit?: number;
}

export interface SmartSearchResponse {
  category: 'sales' | 'students' | 'duplicateBarcode' | 'multipleCompletedSales' | 'missingSale' | 'missingBarcode';
  records: SmartSearchRecord[] | InvestigationGroup[];
  pagination: { page: number; limit: number; hasMore: boolean; total?: number };
  scope: { kind: 'all' } | { kind: 'companies'; companyCodes: string[]; resolved: boolean };
}

export class SmartSearchServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'SmartSearchServiceError';
  }
}

const MAX_PAGE = 1000;
const MAX_INVESTIGATION_MEMBER_ROWS_PER_RESPONSE = 500;
const SALE_FILTERS = new Set(['amount', 'subtotal', 'packing', 'bill', 'seller', 'date', 'status']);
const INVESTIGATION_FILTER = (filter: SearchFilter) => filter.kind === 'duplicate' || filter.kind === 'missing';

function categoryFor(filters: SearchFilter[]): 'sales' | 'students' {
  if (filters.some((filter) => SALE_FILTERS.has(filter.kind))) return 'sales';
  if (filters.some((filter) => filter.kind === 'barcode' || filter.kind === 'student' || filter.kind === 'name')) return 'students';
  return 'sales';
}

function responseCategoryFor(filters: SearchFilter[]): SmartSearchResponse['category'] {
  const investigation = filters.find((filter) => filter.kind === 'duplicate' || filter.kind === 'missing');
  if (investigation?.kind === 'duplicate') return investigation.target === 'barcode' ? 'duplicateBarcode' : 'multipleCompletedSales';
  if (investigation?.kind === 'missing') return investigation.target === 'sale' ? 'missingSale' : 'missingBarcode';
  return categoryFor(filters);
}

async function resolveCompanyValue(repository: SmartSearchRepository, value: string): Promise<SmartCompany[]> {
  const code = await repository.findCompanyByExactCode(value);
  if (code.length) return code;
  const name = await repository.findCompaniesByExactName(value);
  if (name.length) return name;
  return repository.findCompaniesByPartial(value);
}

async function resolveCompanies(repository: SmartSearchRepository, values: string[]) {
  const resolutions = await Promise.all(values.map(async (value) => ({ value, matches: await resolveCompanyValue(repository, value) })));
  const ambiguous = resolutions.filter(({ matches }) => matches.length > 1);
  if (ambiguous.length) {
    throw new SmartSearchServiceError('A company filter matches more than one company. Choose an exact company code.', 422, 'AMBIGUOUS_COMPANY', ambiguous.map(({ value, matches }) => ({ value, matches: matches.map(({ code, name }) => ({ code, name })) })));
  }
  const unresolved = resolutions.filter(({ matches }) => matches.length === 0).map(({ value }) => value);
  const resolved = resolutions.flatMap(({ matches }) => matches);
  const unique = [...new Map(resolved.map((company) => [company.id, company])).values()];
  if (unresolved.length && unique.length) {
    throw new SmartSearchServiceError('One or more company values could not be resolved.', 422, 'UNKNOWN_COMPANY', { values: unresolved });
  }
  return { companies: unique, unresolved };
}

function hasExplicitCompanyFilter(filters: SearchFilter[]) {
  return filters.some((filter) => filter.kind === 'company');
}

function companyValues(filters: SearchFilter[]): string[] | null {
  const companyFilter = filters.find((filter) => filter.kind === 'company');
  if (!companyFilter) return null;
  if (companyFilter.operator === 'all') return null;
  return companyFilter.values;
}

function toCriteriaDates(filters: SearchFilter[]): SearchFilter[] {
  return filters.map((filter) => {
    if (filter.kind !== 'date') return filter;
    if (filter.operator === 'day') {
      return { ...filter, start: colomboMidnightUtc(filter.start).toISOString(), endExclusive: colomboMidnightUtc(filter.endExclusive).toISOString() };
    }
    return { ...filter, start: colomboMidnightUtc(filter.start).toISOString(), endExclusive: colomboMidnightUtc(filter.endExclusive).toISOString() };
  });
}

export function createSmartSearchService(repository: SmartSearchRepository) {
  return {
    async search(request: SmartSearchRequest): Promise<SmartSearchResponse> {
      if (!Number.isInteger(request.page) || request.page < 1 || request.page > MAX_PAGE) {
        throw new SmartSearchServiceError(`Page must be an integer from 1 to ${MAX_PAGE}.`, 400, 'INVALID_PAGE');
      }
      if (!Number.isInteger(request.limit) || request.limit < 1 || request.limit > 100) {
        throw new SmartSearchServiceError('Limit must be an integer from 1 to 100.', 400, 'INVALID_LIMIT');
      }
      if (request.role !== 'superadmin') {
        throw new SmartSearchServiceError('Forbidden.', 403, 'FORBIDDEN');
      }
      const parsed = parseSmartSearch(request.query, request.role);
      if (parsed.mode !== 'smart') {
        const errors: SearchValidationError[] = parsed.errors.length
          ? parsed.errors
          : [{ code: 'EXPECTED_COMMAND', message: 'Enter one or more recognized Smart Search commands.' }];
        throw new SmartSearchServiceError('Smart Search command is invalid.', 400, 'INVALID_SMART_SEARCH', errors);
      }
      const investigation = parsed.filters.find(INVESTIGATION_FILTER) as Extract<SearchFilter, { kind: 'duplicate' | 'missing' }> | undefined;
      if (request.groupId && !investigation) throw new SmartSearchServiceError('Group expansion requires an investigation command.', 400, 'INVALID_GROUP_REQUEST');
      if (request.groupId && (request.groupId.length > 200 || !request.groupId.trim())) throw new SmartSearchServiceError('Invalid investigation group identifier.', 400, 'INVALID_GROUP_ID');
      const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
      if (request.groupId && investigation?.kind === 'duplicate' && investigation.target === 'student' && !new RegExp(`^${uuid}:${uuid}$`, 'i').test(request.groupId)) throw new SmartSearchServiceError('Invalid investigation group identifier.', 400, 'INVALID_GROUP_ID');
      if (request.groupId && investigation?.kind === 'missing' && !new RegExp(`^${uuid}$`, 'i').test(request.groupId)) throw new SmartSearchServiceError('Invalid investigation group identifier.', 400, 'INVALID_GROUP_ID');
      if (request.groupId && investigation?.kind === 'duplicate' && investigation.target === 'barcode' && (request.groupId.length > 100 || !request.groupId.trim())) throw new SmartSearchServiceError('Invalid investigation group identifier.', 400, 'INVALID_GROUP_ID');
      const memberPage = request.memberPage ?? 1;
      const requestedMemberLimit = request.memberLimit ?? 10;
      if (!Number.isInteger(memberPage) || memberPage < 1 || memberPage > MAX_PAGE || !Number.isInteger(requestedMemberLimit) || requestedMemberLimit < 1 || requestedMemberLimit > 50) {
        throw new SmartSearchServiceError('Invalid investigation member pagination.', 400, 'INVALID_MEMBER_PAGINATION');
      }
      const groupCountBound = request.groupId ? 1 : request.limit;
      const memberLimit = Math.min(requestedMemberLimit, Math.max(1, Math.floor(MAX_INVESTIGATION_MEMBER_ROWS_PER_RESPONSE / groupCountBound)));

      const values = companyValues(parsed.filters);
      const explicitScope = hasExplicitCompanyFilter(parsed.filters);
      let companyIds: string[] | null = null;
      let scope: SmartSearchResponse['scope'] = { kind: 'all' };
      if (values) {
        const { companies, unresolved } = await resolveCompanies(repository, values);
        if (!companies.length) {
          return {
            category: responseCategoryFor(parsed.filters), records: [],
            pagination: { page: request.page, limit: request.limit, hasMore: false },
            scope: { kind: 'companies', companyCodes: values, resolved: false },
          };
        }
        companyIds = companies.map(({ id }) => id);
        scope = { kind: 'companies', companyCodes: companies.map(({ code }) => code), resolved: true };
        // unresolved was handled above when at least one company resolved.
        void unresolved;
      } else if (explicitScope) {
        // Explicit company:all uses the same all-company scope without resolving caller input.
        scope = { kind: 'all' };
      }

      const category = categoryFor(parsed.filters);
      const criteria: SmartSearchCriteria = {
        filters: toCriteriaDates(parsed.filters.filter((filter) => filter.kind !== 'company' && filter.kind !== 'duplicate' && filter.kind !== 'missing')),
        companyIds,
        offset: (request.page - 1) * request.limit,
        limit: request.limit,
      };
      if (investigation) {
        const page = await repository.investigate(criteria, investigation, memberPage, memberLimit, request.groupId);
        const category = investigation.kind === 'duplicate'
          ? investigation.target === 'barcode' ? 'duplicateBarcode' : 'multipleCompletedSales'
          : investigation.target === 'sale' ? 'missingSale' : 'missingBarcode';
        return { category, records: page.groups.slice(0, request.limit), pagination: { page: request.page, limit: request.limit, hasMore: page.hasMore }, scope };
      }
      const page = category === 'sales'
        ? await repository.searchSales(criteria)
        : await repository.searchStudents(criteria);
      return {
        category,
        records: page.rows.slice(0, request.limit),
        pagination: { page: request.page, limit: request.limit, hasMore: page.hasMore },
        scope,
      };
    },
  };
}

export { colomboMidnightUtc };
