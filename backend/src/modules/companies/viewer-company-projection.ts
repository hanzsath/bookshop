export interface ViewerCompanyInput {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  permissions: string[];
}

export function projectViewerCompany(company: ViewerCompanyInput) {
  return {
    id: company.id,
    code: company.code,
    name: company.name,
    isActive: company.isActive,
    permissions: company.permissions,
  };
}
