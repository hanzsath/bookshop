import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('sidebar collapse state is local to the sidebar and retains its desktop dimensions', async () => {
  const layout = await read('../src/components/Layout.tsx');
  const sidebar = await read('../src/components/Sidebar.tsx');

  assert.match(sidebar, /const \[open, setOpen\] = useState\(true\)/);
  assert.doesNotMatch(layout, /const \[open, setOpen\]/);
  assert.doesNotMatch(layout, /<Sidebar\s+open=\{open\}|setOpen=\{setOpen\}/);
  assert.match(sidebar, /aria-label=\{open \? 'Collapse sidebar' : 'Expand sidebar'\}/);
  assert.match(sidebar, /aria-expanded=\{open\}/);
  assert.match(sidebar, /'w-60'/);
  assert.match(sidebar, /'w-\[72px\]'/);
  assert.match(sidebar, /setOpen\(\(current\) => !current\)/);
  assert.doesNotMatch(sidebar, /sidebar-content-in|motion-fade-in/);
});

test('sidebar width transition is explicit, synchronized by flex layout, and reduced-motion aware', async () => {
  const sidebarCss = await read('../src/components/Sidebar.css');
  const layoutCss = await read('../src/components/Layout.css');
  const layout = await read('../src/components/Layout.tsx');
  const sidebar = await read('../src/components/Sidebar.tsx');

  assert.match(sidebarCss, /\.sidebar-shell\s*\{[^}]*transition-property:\s*width, background-color, border-color, transform/s);
  assert.match(sidebarCss, /transition-duration:\s*var\(--motion-standard\)/);
  assert.match(sidebarCss, /transition-timing-function:\s*cubic-bezier\(0\.2, 0\.8, 0\.2, 1\)/);
  assert.match(sidebarCss, /\.sidebar-collapse-chevron\s*\{[^}]*transform var\(--motion-standard\) cubic-bezier\(0\.2, 0\.8, 0\.2, 1\)/s);
  assert.match(sidebar, /sidebar-collapse-chevron/);
  assert.match(sidebarCss, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(sidebarCss, /transition:\s*all|transition-property:\s*all/);
  assert.doesNotMatch(layoutCss, /transition:\s*all|transition-property:\s*all/);
  assert.match(layout, /app-workspace flex min-h-0 min-w-0 flex-1 flex-col/);
  assert.match(sidebarCss, /\.sidebar-nav-item\s*\{[^}]*transition:/s);
});

test('dashboard chart geometry updates are coalesced and observer resources are cleaned up', async () => {
  const charts = await read('../src/components/DashboardAnalytics.tsx');

  assert.match(charts, /new ResizeObserver\(\(\) => \{[\s\S]*?clearTimeout\(resizeTimeout\)[\s\S]*?setTimeout\([\s\S]*?\}, 100\)/);
  assert.match(charts, /setWidth\(\(current\) => current === nextWidth \? current : nextWidth\)/);
  assert.match(charts, /observer\.disconnect\(\);[\s\S]*?clearTimeout\(resizeTimeout\)/);
  assert.match(charts, /preserveAspectRatio="xMidYMid meet"/);
  assert.match(charts, /viewBox=\{`0 0 \$\{width\} \$\{height\}`\}/);
});
