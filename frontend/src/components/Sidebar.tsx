import { useCompany } from '../lib/company';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import Logo from './Logo';
import { useAuth } from '../lib/auth';
import { hasPermission } from '../lib/permissions';
import { ITEM_SALES_SUMMARY_ROLES, roleAllowed } from '../lib/item-sales-summary-access';
import { filterSidebarItemsForRole, resolveActiveSidebarRoute } from './sidebar-navigation';
import './Sidebar.css';
import type { Permission } from '../lib/permissions';
import {
  IconDashboard,
  IconUsers,
  IconLock,
  IconBox,
  IconPackage,
  IconReceipt,
  IconPlus,
  IconBuilding,
  IconTrendUp,
  IconUser,
  IconWarning,
  IconSettings,
  IconCalendar,
  IconChevronRight,
  IconX,
  IconDownload,
} from './icons';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  featured?: boolean;
  permission?: Permission;
  roles?: Array<'superadmin' | 'admin' | 'user' | 'viewer'>;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface SidebarTooltip {
  label: string;
  top: number;
  left: number;
  target: HTMLAnchorElement;
}

const WORKSPACE: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icon: <IconDashboard size={19} />,
    end: true,
  },
];

const SALES: NavItem[] = [
  {
    to: '/sales/new',
    label: 'New Sale',
    icon: <IconPlus size={19} />,
    featured: true,
    end: true,
  },
  {
    to: '/sales',
    label: 'Sales',
    icon: <IconReceipt size={19} />,
  },
  {
    to: '/other-invoices',
    label: 'Other Billing',
    icon: <IconReceipt size={19} />,
    permission: 'other-invoices:view',
  },
];

const PEOPLE: NavItem[] = [
  {
    to: '/students',
    label: 'Students',
    icon: <IconUsers size={19} />,
  },
];

const INVENTORY: NavItem[] = [
  {
    to: '/items',
    label: 'Items',
    icon: <IconBox size={19} />,
    permission: 'items:edit',
  },
  {
    to: '/stock',
    label: 'Stock',
    icon: <IconPackage size={19} />,
  },
];

const INSIGHTS: NavItem[] = [
  {
    to: '/reports',
    label: 'Reports',
    icon: <IconTrendUp size={19} />,
    permission: 'reports:view',
  },
  {
    to: '/reports/item-sales-summary',
    label: 'Item Sales Summary',
    icon: <IconBox size={19} />,
    end: true,
    roles: [...ITEM_SALES_SUMMARY_ROLES],
  },
  {
    to: '/exports',
    label: 'Hand Over Items',
    icon: <IconDownload size={19} />,
    end: true,
    permission: 'exports:create',
  },
];

interface SidebarProps {
  open: boolean;
  setOpen: (value: boolean) => void;
  isMobile: boolean;
  mobileOpen: boolean;
  onCloseMobile: (restoreFocus?: boolean) => void;
}

export default function Sidebar({
  open,
  setOpen,
  isMobile,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { user } = useAuth();
  const { active } = useCompany();
  const location = useLocation();
  const [tooltip, setTooltip] = useState<SidebarTooltip | null>(null);

  const canManagePermissions = user?.role === 'superadmin' || user?.role === 'admin';

  const filterItems = (items: NavItem[]) =>
    filterSidebarItemsForRole(items, user?.role).filter(
      (item) =>
        (!item.permission || hasPermission(user, item.permission)) &&
        roleAllowed(user?.role, item.roles),
    );

  const administration: NavItem[] = [
    {
      to: '/companies',
      label: 'Companies',
      icon: <IconBuilding size={19} />,
    },
    ...(hasPermission(user, 'salaries:enter')
      ? [
          {
            to: '/employees',
            label: 'Employees',
            icon: <IconUser size={19} />,
          },
          {
            to: '/salaries',
            label: 'Salaries',
            icon: <IconReceipt size={19} />,
          },
          {
            to: '/attendance',
            label: 'Attendance',
            icon: <IconCalendar size={19} />,
          },
        ]
      : []),
  ];

  const settingsItems: NavItem[] = [
    { to: '/audit', label: 'Audit Log', icon: <IconWarning size={19} />, permission: 'audit:view' },
    ...(hasPermission(user, 'settings:edit') || hasPermission(user, 'other-invoices:settings')
      ? [
          {
            to: '/settings',
            label: 'General Settings',
            icon: <IconSettings size={19} />,
          },
        ]
      : []),
    ...(hasPermission(user, 'users:manage')
      ? [
          {
            to: '/users',
            label: 'User Management',
            icon: <IconUsers size={19} />,
          },
        ]
      : []),
    ...(canManagePermissions
      ? [
          {
            to: '/permissions',
            label: 'Permission Manager',
            icon: <IconLock size={19} />,
          },
        ]
      : []),
  ];
  const visibleSettingsItems = filterSidebarItemsForRole(settingsItems, user?.role);

  const groups: NavGroup[] = [
    { title: 'Workspace', items: filterItems(WORKSPACE) },
    { title: 'Sales', items: filterItems(SALES).filter((item) => item.to !== '/sales/new' ||
      !active || active.permissions?.includes('sales:create')) },
    { title: 'People', items: filterItems(PEOPLE) },
    { title: 'Inventory', items: filterItems(INVENTORY) },
    { title: 'Insights', items: filterItems(INSIGHTS) },
    { title: 'Administration', items: filterItems(administration) },
  ];

  const visibleItems = [...groups.flatMap((group) => group.items), ...visibleSettingsItems];
  const activeRoute = resolveActiveSidebarRoute(location.pathname, visibleItems);

  const expanded = open || mobileOpen;
  const showCollapsedTooltip = (label: string, target: HTMLAnchorElement) => {
    if (expanded || isMobile) return;
    const rect = target.getBoundingClientRect();
    const tooltipWidth = Math.min(256, Math.max(0, window.innerWidth - 32));
    const preferredLeft = rect.right + 8;
    const left = preferredLeft + tooltipWidth <= window.innerWidth - 8
      ? preferredLeft
      : Math.max(8, rect.left - tooltipWidth - 8);
    setTooltip({ label, top: rect.top + rect.height / 2, left, target });
  };
  const hideCollapsedTooltip = (target: HTMLAnchorElement, force = false) => {
    if (force) {
      setTooltip(null);
      return;
    }
    if (target === document.activeElement || target.matches(':hover')) return;
    setTooltip(null);
  };
  const tooltipHandlers = !expanded && !isMobile
    ? { onShowTooltip: showCollapsedTooltip, onHideTooltip: hideCollapsedTooltip }
    : {};

  useEffect(() => {
    setTooltip(null);
  }, [expanded, isMobile, location.pathname]);

  useEffect(() => {
    if (expanded || isMobile) return;
    const dismissTooltip = () => setTooltip(null);
    window.addEventListener('resize', dismissTooltip);
    return () => window.removeEventListener('resize', dismissTooltip);
  }, [expanded, isMobile]);

  const visibleTooltip = tooltip?.target.isConnected ? tooltip : null;

  return (
    <>
      <aside
        aria-hidden={isMobile && !mobileOpen}
        aria-modal={isMobile && mobileOpen ? true : undefined}
        aria-label={isMobile && mobileOpen ? 'Main navigation' : undefined}
        role={isMobile && mobileOpen ? 'dialog' : undefined}
        hidden={isMobile && !mobileOpen}
        className={`app-sidebar sidebar-shell relative z-40 flex h-dvh shrink-0 flex-col
        overflow-visible border-r transition-[width,background-color,border-color,transform]
        duration-[var(--motion-standard)] ease-[var(--motion-ease-out)]
        ${
          isMobile
            ? `fixed inset-y-0 left-0 z-[60] w-[min(18rem,calc(100vw-3rem))] shadow-pop ${
                mobileOpen ? 'translate-x-0' : '-translate-x-full'
              }`
            : open
              ? 'w-60'
              : 'w-[72px]'
        }`}
      >
      {/* Brand */}
      <div
        className={`sidebar-brand relative flex h-16 shrink-0 items-center
          ${expanded ? 'gap-3 px-4' : 'justify-center px-2'}`}
      >
        <div className="sidebar-brand-mark grid h-10 w-10 shrink-0 place-items-center">
          <Logo size={28} />
        </div>

        {expanded && (
          <div className="sidebar-content-in motion-fade-in sidebar-brand-copy min-w-0 flex-1">
            <p className="sidebar-brand-name truncate">
              Bookshop
            </p>
            <p className="sidebar-brand-subtitle mt-0.5 truncate">
              Management
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setTooltip(null);
            setOpen(!open);
          }}
          aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={open}
          aria-controls="main-sidebar-navigation"
          title={open ? 'Collapse sidebar' : 'Expand sidebar'}
          className={`sidebar-collapse-control grid h-11 w-11 shrink-0 place-items-center
            rounded-lg outline-none
            transition-[background-color,color,box-shadow,transform]
            duration-150
            focus-visible:ring-2 focus-visible:ring-brand-500/50
            max-sm:hidden active:scale-95
            ${
              open
                ? 'ml-auto'
                : 'absolute -right-3 top-[4.5rem] z-50 border border-slate-300/70 bg-white shadow-md shadow-slate-900/[0.06]'
            }`}
        >
          <IconChevronRight
            size={16}
            aria-hidden="true"
            className={`transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        <button
          id="mobile-navigation-close"
          type="button"
          aria-label="Close navigation"
          onClick={() => onCloseMobile()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg
            text-slate-500 transition-colors hover:bg-white/80 hover:text-slate-800
            focus-visible:ring-2 focus-visible:ring-brand-500/50 sm:hidden"
        >
          <IconX size={17} aria-hidden="true" />
        </button>
      </div>

      {/* Navigation */}
      <nav
        id="main-sidebar-navigation"
        aria-label="Main navigation"
        onScroll={() => setTooltip(null)}
        className="sidebar-nav min-h-0 flex-1 space-y-4 overflow-x-hidden
          overflow-y-auto px-3 py-4"
      >
        {groups.map((group) => (
          <NavSection
            key={group.title}
            title={group.title}
            open={expanded}
            items={group.items}
            activeRoute={activeRoute}
            onNavigate={isMobile ? () => onCloseMobile(false) : undefined}
            {...tooltipHandlers}
          />
        ))}

        {/* Settings group */}
        {visibleSettingsItems.length > 0 && (
          user?.role === 'user' ? (
            <NavSection
              title="More"
              items={visibleSettingsItems}
              open={expanded}
              activeRoute={activeRoute}
              onNavigate={isMobile ? () => onCloseMobile(false) : undefined}
              {...tooltipHandlers}
            />
          ) : (
            <SettingsSection
              items={visibleSettingsItems}
              open={expanded}
              activeRoute={activeRoute}
              onNavigate={isMobile ? () => onCloseMobile(false) : undefined}
              {...tooltipHandlers}
            />
          )
        )}
      </nav>
      </aside>
      {visibleTooltip && typeof document !== 'undefined' && createPortal(
        <div
          className="sidebar-tooltip"
          role="tooltip"
          aria-hidden="true"
          style={{ top: visibleTooltip.top, left: visibleTooltip.left }}
        >
          {visibleTooltip.label}
        </div>,
        document.body,
      )}
    </>
  );
}

function NavSection({
  title,
  open,
  items,
  activeRoute,
  onNavigate,
  onShowTooltip,
  onHideTooltip,
}: {
  title: string;
  open: boolean;
  items: NavItem[];
  activeRoute: string | null;
  onNavigate?: () => void;
  onShowTooltip?: (label: string, target: HTMLAnchorElement) => void;
  onHideTooltip?: (target: HTMLAnchorElement, force?: boolean) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="sidebar-section space-y-1">
      {open ? (
        <h2
          className="sidebar-content-in motion-fade-in sidebar-section-heading mb-1 px-3 pb-1 pt-1"
        >
          {title}
        </h2>
      ) : (
        <div aria-hidden="true" className="sidebar-section-divider mx-auto mb-2 h-px w-8" />
      )}

      {items.map((item) => (
        <NavItem
          key={item.to}
          item={item}
          active={activeRoute === item.to}
          open={open}
          onNavigate={onNavigate}
          onShowTooltip={onShowTooltip}
          onHideTooltip={onHideTooltip}
        />
      ))}
    </div>
  );
}

function SettingsSection({
  items,
  open,
  activeRoute,
  onNavigate,
  onShowTooltip,
  onHideTooltip,
}: {
  items: NavItem[];
  open: boolean;
  activeRoute: string | null;
  onNavigate?: () => void;
  onShowTooltip?: (label: string, target: HTMLAnchorElement) => void;
  onHideTooltip?: (target: HTMLAnchorElement, force?: boolean) => void;
}) {
  const location = useLocation();

  const isSettingsRoute = Boolean(resolveActiveSidebarRoute(location.pathname, items));

  const [expanded, setExpanded] = useState(isSettingsRoute);

  useEffect(() => {
    if (isSettingsRoute) {
      setExpanded(true);
    }
  }, [isSettingsRoute]);

  // In collapsed sidebar mode, keep a direct link to Settings.
  if (!open) {
    const settingsItem = items.find((item) => item.to === '/settings');

    if (!settingsItem) return null;

    return (
      <div className="sidebar-section space-y-1">
        <div aria-hidden="true" className="sidebar-section-divider mx-auto mb-2 h-px w-8" />
        <NavItem
          item={settingsItem}
          active={activeRoute === settingsItem.to}
          open={false}
          onNavigate={onNavigate}
          onShowTooltip={onShowTooltip}
          onHideTooltip={onHideTooltip}
        />
      </div>
    );
  }

  return (
    <div className="sidebar-section sidebar-settings-section space-y-1">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls="sidebar-settings-items"
        className="sidebar-settings-toggle group flex min-h-11 w-full items-center gap-2.5
          rounded-xl px-2.5 text-left text-[13px] font-semibold outline-none
          transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand-500/50"
      >
        <span
          className="sidebar-settings-icon grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors"
        >
          <IconSettings size={19} />
        </span>

        <span className="sidebar-content-in motion-fade-in min-w-0 flex-1">
          Settings
        </span>

        <IconChevronRight
          size={15}
          className={`mr-1 shrink-0 text-slate-400 transition-transform
            duration-200 ${expanded ? 'rotate-90' : ''}`}
        />
      </button>

      {expanded && (
        <div
          id="sidebar-settings-items"
          className="sidebar-settings-items ml-4 space-y-1 border-l pl-2"
        >
          {items.map((item) => (
            <NavItem
              key={item.to}
              item={item}
              active={activeRoute === item.to}
              open={true}
              onNavigate={onNavigate}
              onShowTooltip={onShowTooltip}
              onHideTooltip={onHideTooltip}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NavItem({
  item,
  active,
  open,
  onNavigate,
  onShowTooltip,
  onHideTooltip,
}: {
  item: NavItem;
  active: boolean;
  open: boolean;
  onNavigate?: () => void;
  onShowTooltip?: (label: string, target: HTMLAnchorElement) => void;
  onHideTooltip?: (target: HTMLAnchorElement, force?: boolean) => void;
}) {
  const base = `sidebar-nav-item group relative flex min-h-11 items-center
    rounded-xl text-[13px] outline-none
    transition-[background-color,color,box-shadow]
    duration-150 ease-out focus-visible:ring-2 focus-visible:ring-brand-500/50
    ${open ? 'gap-2.5 px-2.5' : 'justify-center px-0'}`;
  const className = item.featured
    ? `${base} sidebar-nav-link-featured ${active ? 'is-active' : 'is-inactive'}`
    : `${base} ${active
      ? 'is-active'
      : 'is-inactive'}`;

  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      onPointerEnter={(event) => onShowTooltip?.(item.label, event.currentTarget)}
      onPointerLeave={(event) => onHideTooltip?.(event.currentTarget)}
      onFocus={(event) => onShowTooltip?.(item.label, event.currentTarget)}
      onBlur={(event) => onHideTooltip?.(event.currentTarget)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onHideTooltip?.(event.currentTarget, true);
      }}
      aria-label={!open ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={className}
    >
      <>
          {active && !item.featured && (
            <span
              aria-hidden="true"
              className="sidebar-active-indicator absolute bottom-2 left-0
                top-2 w-[3px] rounded-r-full bg-brand-600"
            />
          )}

          {item.featured && active && (
            <span
              aria-hidden="true"
              className="sidebar-active-indicator absolute bottom-2 left-0
                top-2 w-[3px] rounded-r-full bg-brand-700"
            />
          )}

          <span
            aria-hidden="true"
            className={`sidebar-nav-icon ${item.featured ? 'is-featured' : ''} ${active ? 'is-active' : 'is-inactive'} grid h-9 w-9 shrink-0 place-items-center rounded-lg`}
          >
            {item.icon}
          </span>

          {open && (
            <>
              <span className="sidebar-content-in motion-fade-in min-w-0 flex-1 truncate">
                {item.label}
              </span>

              {active && (
                <span
                  aria-hidden="true"
                  className="mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-700"
                />
              )}
            </>
          )}
      </>
    </Link>
  );
}
