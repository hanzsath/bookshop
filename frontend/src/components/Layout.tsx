import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import RouteContent from './RouteContent';
import MaintenanceBanner from './MaintenanceBanner';
import './Layout.css';

export default function Layout() {
  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  );
  const mobileWasOpen = useRef(false);
  const restoreDrawerFocus = useRef(true);
  const mainRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [pathname]);

  useEffect(() => {
    document.documentElement.classList.add('app-layout-active');
    document.body.classList.add('app-layout-active');

    return () => {
      document.documentElement.classList.remove('app-layout-active');
      document.body.classList.remove('app-layout-active');
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const updateViewport = () => {
      setIsMobile(mediaQuery.matches);
      if (!mediaQuery.matches) setMobileOpen(false);
    };

    updateViewport();
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      if (mobileWasOpen.current && isMobile && restoreDrawerFocus.current) {
        document.getElementById('mobile-navigation-toggle')?.focus();
      }
      restoreDrawerFocus.current = true;
      mobileWasOpen.current = false;
      return;
    }

    mobileWasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('mobile-navigation-close')?.focus();

    const getDrawer = () => document.querySelector<HTMLElement>('.app-sidebar[aria-modal="true"]');
    const getFocusableElements = (drawer: HTMLElement) =>
      Array.from(drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) =>
        !element.hasAttribute('hidden') &&
        element.getAttribute('aria-hidden') !== 'true' &&
        element.getClientRects().length > 0,
      );

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }

      if (event.key !== 'Tab') return;

      const drawer = getDrawer();
      if (!drawer) return;
      const focusable = getFocusableElements(drawer);
      if (focusable.length === 0) {
        event.preventDefault();
        document.getElementById('mobile-navigation-close')?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !drawer.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !drawer.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    function containProgrammaticFocus(event: FocusEvent) {
      const drawer = getDrawer();
      if (!drawer || drawer.contains(event.target as Node)) return;
      document.getElementById('mobile-navigation-close')?.focus();
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', containProgrammaticFocus);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', containProgrammaticFocus);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen, isMobile]);

  return (
    <div className="app-shell flex h-dvh overflow-hidden max-[374px]:min-w-0">
      {isMobile && mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-slate-950/35 sm:hidden"
        />
      )}
      <Sidebar
        open={open}
        setOpen={setOpen}
        isMobile={isMobile}
        mobileOpen={mobileOpen}
        onCloseMobile={(restoreFocus = true) => {
          restoreDrawerFocus.current = restoreFocus;
          setMobileOpen(false);
        }}
      />

      <div
        className="app-workspace flex min-h-0 min-w-0 flex-1 flex-col"
        hidden={mobileOpen}
      >
        <div className="shrink-0">
          <Header
            mobileNavigationOpen={mobileOpen}
            onToggleMobileNavigation={() => setMobileOpen((current) => !current)}
          />
        </div>

        <MaintenanceBanner />

        <main ref={mainRef} className="app-main min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:py-6 lg:px-6 max-[374px]:px-3">
          <div className="app-main-content">
            <RouteContent routeKey={pathname}>
              <Outlet />
            </RouteContent>
          </div>
        </main>
      </div>
    </div>
  );
}

