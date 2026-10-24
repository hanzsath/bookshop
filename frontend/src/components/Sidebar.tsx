
import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import Logo from './Logo';
import { useAuth } from '../lib/auth';
import {
  IconDashboard,
  IconUsers,
  IconBox,
  IconReceipt,
  IconPlus,
  IconBuilding,
  IconTrendUp,
  IconUser,
  IconWarning,
  IconSettings,
} from './icons';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  featured?: boolean;
}

const PRIMARY: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icon: <IconDashboard size={19} />,
    end: true,
  },
  {
    to: '/sales/new',
    label: 'New Sale',
    icon: <IconPlus size={19} />,
    featured: true,
  },
  {
    to: '/sales',
    label: 'Sales',
    icon: <IconReceipt size={19} />,
  },
  {
    to: '/students',
    label: 'Students',
    icon: <IconUsers size={19} />,
  },
  {
    to: '/reports',
    label: 'Reports',
    icon: <IconTrendUp size={19} />,
  },
];

const SECONDARY_BASE: NavItem[] = [
  {
    to: '/items',
    label: 'Items',
    icon: <IconBox size={19} />,
  },
  {
    to: '/stock',
    label: 'Stock',
    icon: <IconTrendUp size={19} />,
  },
  {
    to: '/companies',
    label: 'Companies',
    icon: <IconBuilding size={19} />,
  },
];

interface SidebarProps {
  open: boolean;
  setOpen: (value: boolean) => void;
}

export default function Sidebar({ open, setOpen }: SidebarProps) {
  const { user } = useAuth();

  const isSuperadmin = user?.role === 'superadmin';
  const isAdmin = user?.role === 'admin';
  const canManageStaff = isSuperadmin || isAdmin;

  const secondary: NavItem[] = [
    ...SECONDARY_BASE,

    ...(canManageStaff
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
            to: '/audit',
            label: 'Audit log',
            icon: <IconWarning size={19} />,
          },
          {
            to: '/settings',
            label: 'Settings',
            icon: <IconSettings size={19} />,
          },
        ]
      : []),

    ...(isSuperadmin
      ? [
          {
            to: '/users',
            label: 'Users',
            icon: <IconUsers size={19} />,
          },
        ]
      : []),
  ];

  return (
    <aside
      className={`relative z-40 flex h-screen shrink-0 flex-col
        overflow-visible border-r border-slate-200/80 bg-white
        transition-[width] duration-200 ease-in-out
        ${open ? 'w-60' : 'w-[72px]'}`}
    >
      {/* Brand */}
      <div
        className={`relative flex h-16 shrink-0 items-center
          border-b border-slate-100/90
          ${open ? 'gap-3 px-4' : 'justify-center px-2'}`}
      >
        <div
          className="grid h-10 w-10 shrink-0 place-items-center
            rounded-xl border border-brand-100/80
            bg-gradient-to-br from-brand-50 to-white
            shadow-sm shadow-brand-900/[0.03]"
        >
          <Logo size={28} />
        </div>

        {open && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900">
              Bookshop
            </p>
            <p className="mt-0.5 truncate text-[10px] font-semibold
              uppercase tracking-[0.16em] text-slate-400">
              Management
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={open}
          title={open ? 'Collapse sidebar' : 'Expand sidebar'}
          className={`grid h-8 w-8 shrink-0 place-items-center
            rounded-lg text-slate-400 outline-none
            transition-all duration-200
            hover:bg-slate-100 hover:text-slate-700
            focus-visible:ring-2 focus-visible:ring-brand-500/40
            ${open
              ? 'ml-auto'
              : 'absolute -right-3 top-[4.5rem] z-50 border border-slate-200 bg-white shadow-sm'
            }`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {open ? (
              <path d="m15 18-6-6 6-6" />
            ) : (
              <path d="m9 18 6-6-6-6" />
            )}
          </svg>
        </button>
      </div>

      {/* Navigation */}
      <nav
        aria-label="Main navigation"
        className="min-h-0 flex-1 space-y-7 overflow-x-hidden
          overflow-y-auto px-3 py-5"
      >
        <NavSection title="Workspace" open={open} items={PRIMARY} />

        <NavSection title="Management" open={open} items={secondary} />
      </nav>

    </aside>
  );
}

function NavSection({
  title,
  open,
  items,
}: {
  title: string;
  open: boolean;
  items: NavItem[];
}) {
  return (
    <div className="space-y-1">
      {open && (
        <h2 className="mb-2 px-3 pb-1 text-[10px] font-bold
          uppercase tracking-[0.16em] text-slate-400">
          {title}
        </h2>
      )}

      {!open && (
        <div className="mx-auto mb-2 h-px w-8 bg-slate-200/80" />
      )}

      {items.map((item) => (
        <NavItem key={item.to} item={item} open={open} />
      ))}
    </div>
  );
}

function NavItem({
  item,
  open,
}: {
  item: NavItem;
  open: boolean;
}) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={!open ? item.label : undefined}
      aria-label={!open ? item.label : undefined}
      className={({ isActive }) => {
        const base = `group relative flex min-h-10 items-center
          rounded-xl text-[13px] outline-none
          transition-all duration-150
          focus-visible:ring-2 focus-visible:ring-brand-500/40
          ${open ? 'gap-2.5 px-2.5' : 'justify-center px-0'}`;

        if (item.featured) {
          return [
            base,
            open ? 'my-1' : 'my-1',
            isActive
              ? 'bg-emerald-100/80 font-semibold text-emerald-800'
              : 'bg-emerald-50/70 font-medium text-emerald-800 hover:bg-emerald-100',
          ].join(' ');
        }

        return [
          base,
          isActive
            ? 'bg-brand-50 font-semibold text-brand-700'
            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
        ].join(' ');
      }}
    >
      {({ isActive }) => (
        <>
          {/* Active route indicator */}
          {isActive && !item.featured && (
            <span
              aria-hidden="true"
              className="absolute bottom-2 left-0 top-2
                w-[3px] rounded-r-full bg-brand-600"
            />
          )}

          {item.featured && (
            <span
              aria-hidden="true"
              className={`absolute bottom-2 left-0 top-2 w-[3px]
                rounded-r-full ${
                  isActive ? 'bg-emerald-600' : 'bg-emerald-300'
                }`}
            />
          )}

          {/* Icon tile */}
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center
              rounded-lg transition-all duration-150 ${
                item.featured
                  ? isActive
                    ? 'bg-emerald-200/70 text-emerald-800'
                    : 'bg-emerald-100/70 text-emerald-700 group-hover:bg-emerald-200/70'
                  : isActive
                    ? 'bg-white/80 text-brand-600 shadow-sm shadow-brand-900/[0.04]'
                    : 'text-slate-400 group-hover:bg-white group-hover:text-slate-700'
              }`}
          >
            {item.icon}
          </span>

          {open && (
            <>
              <span className="min-w-0 flex-1 truncate">
                {item.label}
              </span>

              {isActive && (
                <span
                  aria-hidden="true"
                  className={`mr-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                    item.featured ? 'bg-emerald-600' : 'bg-brand-500'
                  }`}
                />
              )}
            </>
          )}
        </>
      )}
    </NavLink>
  );
}

