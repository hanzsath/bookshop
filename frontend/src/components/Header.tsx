import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { useAlertsCount } from '../lib/useAlertsCount';
import { companyColor, initials } from '../lib/companyColor';
import {
  IconChevronDown,
  IconLogout,
  IconBell,
  IconSearch,
  IconX,
  IconMenu,
} from './icons';
import GlobalSearch from './GlobalSearch';
import Calculator from './Calculator';
import { getInitialCompanyOptionIndex, moveCompanyOption } from './company-selector-navigation';
import './Header.css';

interface HeaderProps {
  mobileNavigationOpen?: boolean;
  onToggleMobileNavigation?: () => void;
}

export default function Header({
  mobileNavigationOpen = false,
  onToggleMobileNavigation,
}: HeaderProps = {}) {
  const { user, logout } = useAuth();
  const { companies, active, setActive } = useCompany();
  const navigate = useNavigate();
  const location = useLocation();
  const { count: alertCount } = useAlertsCount();

  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const logoutButtonRef = useRef<HTMLButtonElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchButtonRef = useRef<HTMLButtonElement>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);
  const [companyActiveIndex, setCompanyActiveIndex] = useState(0);
  const companyMenuRef = useRef<HTMLDivElement>(null);
  const companyButtonRef = useRef<HTMLButtonElement>(null);
  const companyListboxRef = useRef<HTMLDivElement>(null);

  const activeColor = active ? companyColor(active.code) : null;
  const displayName = user?.displayName || 'User';
  const role = user?.role || 'Staff';
  const isViewer = user?.role === 'viewer';
  const availableCompanies = companies.filter((company) => company.isActive);
  const safeCompanyActiveIndex = Math.min(
    companyActiveIndex,
    Math.max(0, availableCompanies.length - 1),
  );

  useEffect(() => {
    setMobileSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function openMobileSearch(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (!window.matchMedia('(max-width: 639px)').matches) return;
      event.preventDefault();
      setMobileSearchOpen(true);
      setMenuOpen(false);
      setCompanyMenuOpen(false);
    }
    window.addEventListener('keydown', openMobileSearch);
    return () => window.removeEventListener('keydown', openMobileSearch);
  }, []);

  useEffect(() => {
    if (!mobileSearchOpen) return;

    mobileSearchRef.current?.querySelector('input')?.focus();

    function handlePointerDown(event: MouseEvent) {
      if (
        mobileSearchRef.current &&
        !mobileSearchRef.current.contains(event.target as Node) &&
        !mobileSearchButtonRef.current?.contains(event.target as Node)
      ) {
        setMobileSearchOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileSearchOpen(false);
        mobileSearchButtonRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileSearchOpen]);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen) logoutButtonRef.current?.focus();
  }, [menuOpen]);

  useEffect(() => {
    if (!companyMenuOpen) return;

    if (companyActiveIndex !== safeCompanyActiveIndex) {
      setCompanyActiveIndex(safeCompanyActiveIndex);
    }
    companyListboxRef.current?.focus();
    const activeOption = availableCompanies[safeCompanyActiveIndex];
    if (activeOption) {
      document.getElementById(`company-option-${activeOption.id}`)?.scrollIntoView({ block: 'nearest' });
    }

  }, [companyMenuOpen, companyActiveIndex, safeCompanyActiveIndex, companies]);

  useEffect(() => {
    if (!companyMenuOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        companyMenuRef.current &&
        !companyMenuRef.current.contains(event.target as Node)
      ) {
        setCompanyMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [companyMenuOpen]);

  function openCompanyMenu() {
    setCompanyActiveIndex(getInitialCompanyOptionIndex(availableCompanies, active?.id));
    setCompanyMenuOpen(true);
    setMenuOpen(false);
    setMobileSearchOpen(false);
  }

  function closeCompanyMenu(restoreFocus = false) {
    setCompanyMenuOpen(false);
    if (restoreFocus) companyButtonRef.current?.focus();
  }

  function selectCompany(id: string) {
    if (!availableCompanies.some((company) => company.id === id)) return;
    setActive(id);
    closeCompanyMenu(true);
  }

  function handleCompanyListboxKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeCompanyMenu(true);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      const company = availableCompanies[safeCompanyActiveIndex];
      if (company) {
        event.preventDefault();
        selectCompany(company.id);
      }
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const nextIndex = moveCompanyOption(event.key, safeCompanyActiveIndex, availableCompanies.length);
      if (nextIndex !== null) setCompanyActiveIndex(nextIndex);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      console.error('Failed to sign out:', error);
      setLoggingOut(false);
    }
  }

  return (
    <header
      className="app-header no-print relative z-30 flex h-16 shrink-0
        items-center gap-3 border-b px-4
        backdrop-blur-xl transition-colors duration-200
        sm:gap-4 sm:px-6 lg:px-8
        max-sm:h-auto max-sm:min-h-16 max-sm:flex-wrap max-sm:py-2 max-[374px]:px-3"
    >
      {/* Company switcher */}
      <div className="header-company-area flex min-w-0 items-center gap-3 max-sm:w-full">
        {onToggleMobileNavigation && (
          <button
            id="mobile-navigation-toggle"
            type="button"
            aria-label={mobileNavigationOpen ? 'Close navigation' : 'Open navigation'}
            aria-controls="main-sidebar-navigation"
            aria-expanded={mobileNavigationOpen}
            onClick={() => {
              setMenuOpen(false);
              setCompanyMenuOpen(false);
              setMobileSearchOpen(false);
              onToggleMobileNavigation();
            }}
            className="header-icon-control grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 transition-colors hover:bg-white hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-brand-500/40 sm:hidden"
          >
            <IconMenu size={18} aria-hidden="true" />
          </button>
        )}
        <div className="hidden shrink-0 flex-col gap-0.5 lg:flex">
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
            Workspace
          </span>
          <span className="text-xs font-medium text-slate-600">
            Active company
          </span>
        </div>

        <div
          ref={companyMenuRef}
          className="header-company-picker relative min-w-0"
        >
          <button
            ref={companyButtonRef}
            type="button"
            aria-label="Choose active company"
            title={active ? `${active.name} (${active.code})` : 'Choose a workspace'}
            aria-haspopup="listbox"
            aria-expanded={companyMenuOpen}
            onClick={() => {
              if (companyMenuOpen) closeCompanyMenu();
              else openCompanyMenu();
            }}
            aria-controls={companyMenuOpen ? 'company-listbox' : undefined}
            className={`header-company-trigger group flex h-11 w-full min-w-0 items-center gap-2.5
              rounded-xl border px-2.5 text-left
              transition-[background-color,border-color,box-shadow]
              duration-200 focus-visible:outline-none
              focus-visible:ring-4 focus-visible:ring-brand-500/10
              sm:px-3 ${
                companyMenuOpen
                  ? 'border-brand-200 bg-white shadow-sm ring-4 ring-brand-500/[0.06]'
                  : 'border-slate-200/80 bg-white/80 shadow-sm shadow-slate-900/[0.02] hover:border-slate-300 hover:bg-white'
              }`}
          >
            <span
              className="header-company-mark relative grid h-8 w-8 shrink-0 place-items-center
                rounded-lg border text-[10px] font-bold"
            >
              {active ? initials(active.code) : '—'}

              {active && (
                <span
                  aria-hidden="true"
                  className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5
                    rounded-full ring-2 ring-white
                    ${activeColor?.dot ?? 'bg-slate-300'}`}
                />
              )}
            </span>

            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="header-company-name truncate text-xs font-semibold text-slate-800 sm:text-sm">
                {active?.name ?? 'Select company'}
              </span>
              <span className="truncate text-[10px] font-medium text-slate-500">
                {active?.code ?? 'Choose a workspace'}
              </span>
            </span>

            <IconChevronDown
              size={15}
              aria-hidden="true"
              className={`shrink-0 text-slate-400 transition-transform duration-200 ${
                companyMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {companyMenuOpen && (
            <div
              className="header-dropdown header-company-dropdown motion-slide-in absolute left-0 top-full z-50 mt-2
                w-[min(320px,calc(100vw-24px))] overflow-hidden
                rounded-2xl border border-slate-200/80 bg-white/95 p-2
                shadow-[0_20px_55px_-20px_rgba(15,23,42,0.25)]
                backdrop-blur-xl"
            >
              <div className="px-2 pb-2 pt-1">
                <p className="text-xs font-semibold text-slate-800">
                  Switch company
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Choose a workspace to continue
                </p>
              </div>

              <div
                ref={companyListboxRef}
                id="company-listbox"
                role="listbox"
                aria-label="Available companies"
                aria-activedescendant={
                  availableCompanies[safeCompanyActiveIndex]
                    ? `company-option-${availableCompanies[safeCompanyActiveIndex].id}`
                    : undefined
                }
                tabIndex={0}
                onKeyDown={handleCompanyListboxKeyDown}
                onBlur={(event) => {
                  if (!companyMenuRef.current?.contains(event.relatedTarget as Node | null)) {
                    closeCompanyMenu();
                  }
                }}
                className="header-company-listbox max-h-72 space-y-1 overflow-y-auto outline-none"
              >
                {availableCompanies.map((company, index) => {
                  const selected = active?.id === company.id;
                  const focused = safeCompanyActiveIndex === index;
                  const color = companyColor(company.code);

                  return (
                    <button
                      key={company.id}
                      id={`company-option-${company.id}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setCompanyActiveIndex(index)}
                      onClick={() => selectCompany(company.id)}
                      className={`header-company-option flex w-full items-center gap-3 rounded-xl
                        border p-2.5 text-left transition-[background-color,border-color]
                        duration-150 ${focused ? 'is-focused' : ''} ${
                          selected
                            ? 'is-selected border-brand-100 bg-brand-50/80'
                            : 'border-transparent hover:border-slate-100 hover:bg-slate-50'
                        }`}
                    >
                      <span
                        className="relative grid h-10 w-10 shrink-0
                          place-items-center rounded-xl border border-slate-200/70
                          text-xs font-bold"
                      >
                        {initials(company.code)}
                        <span
                          aria-hidden="true"
                          className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5
                            rounded-full ring-2 ring-white ${color.dot}`}
                        />
                      </span>

                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate text-sm font-semibold text-slate-800">
                          {company.name}
                        </span>
                        <span className="truncate text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          {company.code}
                        </span>
                      </span>

                      {selected && (
                        <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-semibold text-brand-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}

                {availableCompanies.length === 0 && (
                  <p className="px-3 py-6 text-center text-xs text-slate-500">
                    No companies available.
                  </p>
                )}
              </div>

              <div className="mt-2 border-t border-slate-100 px-2 pt-2">
                <p className="text-[10px] text-slate-500">
                  {availableCompanies.length}{' '}
                  {availableCompanies.length === 1 ? 'company' : 'companies'} available
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="header-search-slot hidden min-w-0 sm:block">
        <GlobalSearch />
      </div>

      {/* Calculator, alerts and account */}
      <div className="header-actions flex min-w-0 shrink-0 items-center gap-1.5 max-sm:w-full max-sm:justify-end sm:gap-2.5">
        <button
          ref={mobileSearchButtonRef}
          type="button"
          aria-label={mobileSearchOpen ? 'Close search' : 'Open search'}
          aria-expanded={mobileSearchOpen}
          onClick={() => {
            setMobileSearchOpen((open) => !open);
            setMenuOpen(false);
            setCompanyMenuOpen(false);
          }}
          className={`header-icon-control grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition-[background-color,border-color,color,transform] duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/10 sm:hidden ${
            mobileSearchOpen
              ? 'border-brand-200 bg-brand-50 text-brand-700'
              : 'border-slate-200/80 bg-white/80 text-slate-500 hover:border-slate-300 hover:bg-white hover:text-slate-800'
          }`}
        >
          {mobileSearchOpen ? <IconX size={18} /> : <IconSearch size={18} />}
        </button>

        <div className="flex shrink-0 items-center">
          <Calculator />
        </div>

        {/* Alerts */}
        {!isViewer && <Link
          to="/alerts"
          aria-label={
            alertCount > 0
              ? `Alerts: ${alertCount} low-stock item${alertCount === 1 ? '' : 's'}`
              : 'Alerts: no low-stock items'
          }
          title={
            alertCount > 0
              ? `${alertCount} low-stock item${alertCount === 1 ? '' : 's'}`
              : 'No low-stock alerts'
          }
          className={`header-icon-control header-alert-control group relative grid h-11 w-11 shrink-0 place-items-center
            rounded-xl border transition-[background-color,border-color,color,transform]
            duration-200 hover:-translate-y-px active:translate-y-0
            focus-visible:outline-none focus-visible:ring-4
            focus-visible:ring-amber-500/15 ${
              alertCount > 0
                ? 'border-amber-200/90 bg-amber-50 text-amber-700 hover:border-amber-300 hover:bg-amber-100'
                : 'border-slate-200/80 bg-white/80 text-slate-500 hover:border-slate-300 hover:bg-white hover:text-slate-700'
            }`}
        >
          <IconBell
            size={19}
            aria-hidden="true"
            className={`transition-transform duration-200 ${
              alertCount > 0
                ? 'group-hover:-rotate-12'
                : 'group-hover:scale-105'
            }`}
          />

          {alertCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1.5 -top-1.5 grid h-[18px]
                min-w-[18px] place-items-center rounded-full
                border-2 border-white bg-rose-500 px-1
                text-[9px] font-extrabold leading-none text-white shadow-sm"
            >
              {alertCount > 99 ? '99+' : alertCount}
            </span>
          )}
        </Link>}

        {/* Account menu */}
        <div
          ref={menuRef}
          className="header-account relative ml-1 border-l border-slate-200/80 pl-2 sm:pl-3"
        >
          <button
            ref={menuButtonRef}
            type="button"
            aria-label={`Account menu for ${displayName}`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => {
              setMenuOpen((open) => !open);
              setCompanyMenuOpen(false);
              setMobileSearchOpen(false);
            }}
            title={displayName}
            className={`header-account-button header-account-trigger group flex items-center gap-2
              rounded-xl border px-1.5 py-1.5 text-left outline-none
              transition-[background-color,border-color,box-shadow] duration-200 sm:gap-2.5 sm:px-2 ${
                menuOpen
                  ? 'border-slate-300 bg-white shadow-sm'
                  : 'border-transparent hover:border-slate-200 hover:bg-white/80'
              } focus-visible:ring-2 focus-visible:ring-brand-500/40`}
          >
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center
                rounded-xl border border-brand-100 bg-brand-50 text-xs font-bold
                text-brand-700 transition-colors group-hover:border-brand-200"
            >
              {initials(displayName)}
            </span>

            <span className="hidden min-w-0 flex-col sm:flex">
              <span className="header-account-name truncate text-sm font-semibold leading-5 text-slate-800">
                {displayName}
              </span>
              <span className="header-account-role mt-0.5 truncate text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                {role}
              </span>
            </span>

            <IconChevronDown
              size={15}
              aria-hidden="true"
              className={`hidden shrink-0 text-slate-400 transition-transform duration-200 sm:block ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account options"
              className="header-dropdown header-account-dropdown motion-slide-in absolute right-0 top-full z-50 mt-2
                w-64 origin-top-right rounded-2xl border border-slate-200/80
                bg-white/95 p-1.5 shadow-[0_20px_55px_-20px_rgba(15,23,42,0.25)]
                backdrop-blur-xl"
            >
              <div className="flex items-center gap-3 rounded-xl bg-slate-50/90 p-3">
                <span
                  aria-hidden="true"
                  className="grid h-11 w-11 shrink-0 place-items-center
                    rounded-xl border border-brand-100 bg-brand-50
                    text-sm font-bold text-brand-700"
                >
                  {initials(displayName)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800" title={displayName}>
                    {displayName}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {user?.username ? `@${user.username}` : role}
                  </p>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {role}
                  </p>
                </div>
              </div>

              <div className="my-1.5 border-t border-slate-100" />

              <button
                ref={logoutButtonRef}
                type="button"
                role="menuitem"
                disabled={loggingOut}
                onClick={handleLogout}
                className="group flex w-full items-center gap-3 rounded-xl
                  px-3 py-2.5 text-left text-sm font-medium text-slate-600
                  outline-none transition-colors duration-150
                  hover:bg-rose-50 hover:text-rose-700
                  focus-visible:bg-rose-50 focus-visible:text-rose-700
                  disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center
                    rounded-lg bg-slate-100 text-slate-500
                    transition-colors group-hover:bg-rose-100
                    group-hover:text-rose-600"
                >
                  <IconLogout size={16} />
                </span>

                <span className="flex-1">
                  {loggingOut ? 'Signing out…' : 'Sign out'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {mobileSearchOpen && (
        <div
          ref={mobileSearchRef}
          className="header-dropdown motion-slide-in absolute left-0 right-0 top-full z-50 border-b border-slate-200/80 bg-white/95 px-4 py-3 shadow-[0_16px_32px_-18px_rgba(15,23,42,0.28)] backdrop-blur-xl sm:hidden"
        >
          <GlobalSearch />
        </div>
      )}
    </header>
  );
}

