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
  const [isMobile, setIsMobile] = useState(false);
  const mobileWasOpen = useRef(false);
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
      if (mobileWasOpen.current && isMobile) {
        document.getElementById('mobile-navigation-toggle')?.focus();
      }
      mobileWasOpen.current = false;
      return;
    }

    mobileWasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('mobile-navigation-close')?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false);
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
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
          className="fixed inset-0 z-50 bg-slate-950/35 sm:hidden"
        />
      )}
      <Sidebar
        open={open}
        setOpen={setOpen}
        isMobile={isMobile}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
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

