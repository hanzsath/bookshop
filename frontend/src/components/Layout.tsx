import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';

export default function Layout() {
  const [open, setOpen] = useState(true);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar open={open} setOpen={setOpen} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header stays visible while main content scrolls */}
        <div className="shrink-0">
          <Header />
        </div>

        {/* Main content area — this is the only scrollable region */}
        <main className="min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1600px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
