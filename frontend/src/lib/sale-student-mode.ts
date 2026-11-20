export type StudentMode = 'new' | 'existing';

export function resolveStudentModeForCompany(input: {
  currentMode: StudentMode;
  companyId: string | null;
  previousCompanyId: string | null;
  canRegisterStudent: boolean;
  previouslyCouldRegisterStudent: boolean;
}): StudentMode {
  if (!input.canRegisterStudent) return 'existing';
  if (input.companyId !== input.previousCompanyId || !input.previouslyCouldRegisterStudent) {
    return 'new';
  }
  return input.currentMode;
}

export function defaultStudentMode(canRegisterStudent: boolean): StudentMode {
  return canRegisterStudent ? 'new' : 'existing';
}
