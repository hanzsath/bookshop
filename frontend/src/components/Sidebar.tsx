import { useCompany } from '../lib/company';
import { useEffect, useState } from 'react';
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
  onCloseMobile: () => void;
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

  return (
    <aside
      aria-hidden={isMobile && !mobileOpen}
      hidden={isMobile && !mobileOpen}
      className={`app-sidebar relative z-40 flex h-dvh shrink-0 flex-col
        overflow-visible border-r transition-[width,background-color,border-color,transform]
        duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]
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
        className={`relative flex h-16 shrink-0 items-center
          border-b border-slate-300/50
          ${expanded ? 'gap-3 px-4' : 'justify-center px-2'}`}
      >
        <div
          className="grid h-10 w-10 shrink-0 place-items-center
            rounded-xl border border-white/80
            bg-gradient-to-br from-white via-white/90 to-blue-100/80
            shadow-sm shadow-slate-900/[0.06]
            transition-transform duration-300 hover:scale-[1.03]"
        >
          <Logo size={28} />
        </div>

        {expanded && (
          <div className="sidebar-content-in min-w-0 flex-1">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900">
              Bookshop
            </p>
            <p className="mt-0.5 truncate text-[10px] font-semibold
              uppercase tracking-[0.16em] text-slate-500">
              Management
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={open}
          aria-controls="main-sidebar-navigation"
          title={open ? 'Collapse sidebar' : 'Expand sidebar'}
          className={`grid h-8 w-8 shrink-0 place-items-center
            rounded-lg text-slate-500 outline-none
            transition-[background-color,color,box-shadow,transform]
            duration-200 hover:bg-white/80 hover:text-slate-800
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
          onClick={onCloseMobile}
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
        className="min-h-0 flex-1 space-y-6 overflow-x-hidden
          overflow-y-auto px-3 py-5"
      >
        {groups.map((group) => (
          <NavSection
            key={group.title}
            title={group.title}
            open={expanded}
            items={group.items}
            activeRoute={activeRoute}
            onNavigate={isMobile ? onCloseMobile : undefined}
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
              onNavigate={isMobile ? onCloseMobile : undefined}
            />
          ) : (
            <SettingsSection
              items={visibleSettingsItems}
              open={expanded}
              activeRoute={activeRoute}
              onNavigate={isMobile ? onCloseMobile : undefined}
            />
          )
        )}
      </nav>
    </aside>
  );
}

function NavSection({
  title,
  open,
  items,
  activeRoute,
  onNavigate,
}: {
  title: string;
  open: boolean;
  items: NavItem[];
  activeRoute: string | null;
  onNavigate?: () => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="space-y-1">
      {open ? (
        <h2
          className="sidebar-content-in mb-2 px-3 pb-1 pt-1 text-[10px]
            font-bold uppercase tracking-[0.17em] text-slate-500"
        >
          {title}
        </h2>
      ) : (
        <div className="mx-auto mb-2 h-px w-8 bg-slate-400/40" />
      )}

      {items.map((item) => (
        <NavItem
          key={item.to}
          item={item}
          active={activeRoute === item.to}
          open={open}
          onNavigate={onNavigate}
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
}: {
  items: NavItem[];
  open: boolean;
  activeRoute: string | null;
  onNavigate?: () => void;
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
      <div className="space-y-1">
        <div className="mx-auto mb-2 h-px w-8 bg-slate-400/40" />
        <NavItem
          item={settingsItem}
          active={activeRoute === settingsItem.to}
          open={false}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls="sidebar-settings-items"
        className={`group flex min-h-11 w-full items-center gap-2.5
          rounded-xl px-2.5 text-left text-[13px] font-semibold
          outline-none transition-colors duration-150
          hover:bg-white/65 focus-visible:ring-2
          focus-visible:ring-brand-500/50
          text-slate-600 hover:text-slate-950`}
      >
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg
            transition-colors
            text-slate-500 group-hover:bg-white/80 group-hover:text-slate-800`}
        >
          <IconSettings size={19} />
        </span>

        <span className="sidebar-content-in min-w-0 flex-1">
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
          className="ml-4 space-y-1 border-l border-slate-300/70 pl-2"
        >
          {items.map((item) => (
            <NavItem
              key={item.to}
              item={item}
              active={activeRoute === item.to}
              open={true}
              onNavigate={onNavigate}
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
}: {
  item: NavItem;
  active: boolean;
  open: boolean;
  onNavigate?: () => void;
}) {
  const base = `group relative flex min-h-11 items-center
    rounded-xl text-[13px] outline-none
    transition-[background-color,color,box-shadow]
    duration-150 ease-out focus-visible:ring-2
    focus-visible:ring-brand-500/50
    ${open ? 'gap-2.5 px-2.5' : 'justify-center px-0'}`;
  const className = item.featured
    ? `${base} sidebar-nav-link-featured ${active ? 'is-active' : 'is-inactive'}`
    : `${base} ${active
      ? 'bg-white/90 font-semibold text-brand-800 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-300/50'
      : 'text-slate-700 hover:bg-white/65 hover:text-slate-950'}`;

  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      title={item.label}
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
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg
              transition-[background-color,color,box-shadow,transform]
              duration-150
              ${
                item.featured
                  ? active
                    ? 'bg-brand-200/80 text-brand-800'
                    : 'bg-brand-50 text-brand-700 group-hover:bg-brand-100'
                  : active
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-500 group-hover:bg-white/80 group-hover:text-slate-800'
              }`}
          >
            {item.icon}
          </span>

          {open && (
            <>
              <span className="sidebar-content-in min-w-0 flex-1 truncate">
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
