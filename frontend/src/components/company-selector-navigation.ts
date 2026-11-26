export type CompanyListboxKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

/** Return the next active option index without changing the selected company. */
export function moveCompanyOption(
  key: CompanyListboxKey,
  currentIndex: number,
  optionCount: number,
): number | null {
  if (optionCount <= 0) return null;

  const current = Math.min(Math.max(currentIndex, 0), optionCount - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return optionCount - 1;
  if (key === 'ArrowDown') return Math.min(current + 1, optionCount - 1);
  return Math.max(current - 1, 0);
}

export function getInitialCompanyOptionIndex(
  companies: ReadonlyArray<{ id: string }>,
  activeCompanyId: string | null | undefined,
): number {
  const selectedIndex = companies.findIndex(({ id }) => id === activeCompanyId);
  return selectedIndex >= 0 ? selectedIndex : 0;
}
