'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Settings } from 'lucide-react';
import { useFilters, toQuery, setSearch, CARRY } from './useFilters';
const items = [
  ['/', 'Executive overview', 'grid'],
  ['/insights', 'Insights', 'spark'],
  ['/inventory', 'Stock report', 'layers'],
  ['/stock', 'Stock ageing', 'clock'],
  ['/sales', 'Sales analysis', 'bars'],
  ['/grn', 'GRN analysis', 'inbox'],
  ['/comparison', 'GRN vs Sales', 'swap'],
  ['/cover', 'Stock vs Sales', 'table'],
  ['/reports', 'Report center', 'file'],
  ['/admin', 'Admin upload center', 'upload'],
];
export function Icon({ name, size = 20 }) {
  const paths = {
    spark: (
      <>
        <path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" />
        <path d="M19 15l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    layers: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
      </>
    ),
    bars: (
      <>
        <path d="M4 3v18h17M9 16v-5m5 5V6m5 10v-8" />
      </>
    ),
    file: (
      <>
        <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    inbox: (
      <>
        <path d="M4 13 7 4h10l3 9v7H4v-7Zm0 0h5l1 3h4l1-3h5" />
      </>
    ),
    swap: (
      <>
        <path d="M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4" />
      </>
    ),
    table: (
      <>
        <path d="M3 4h18v16H3zM3 10h18M3 15h18M9 10v10" />
      </>
    ),
    menu: (
      <>
        <path d="M4 6h16M4 12h16M4 18h16" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M20 12a8 8 0 0 0-14-5M4 12a8 8 0 0 0 14 5" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </>
    ),
    upload: (
      <>
        <path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.grid}
    </svg>
  );
}
export default function Shell({ children }) {
  const path = usePathname();
  const { f } = useFilters();
  const [open, setOpen] = useState(false);
  const carried = toQuery(f, CARRY);
  const link = (href) => (carried && href !== '/admin' && href !== '/reports' ? href + '?' + carried : href);
  const router = useRouter();
  const page = items.find(([href]) => href === path)?.[1] || 'Reports';
  const search = (e) => {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get('q').trim();
    if (!q) return;
    const query = toQuery({ ...f, q }, [...CARRY, 'q']);
    if (path === '/inventory') setSearch(query);
    else router.push('/inventory?' + query);
  };
  const current = (href) => ({
    className: path === href ? 'active' : '',
    'aria-current': path === href ? 'page' : undefined,
    onClick: () => setOpen(false),
  });
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className={'sidebar' + (open ? ' open' : '')}>
        <div className="sidetop">
          <Link className="brand" href={link('/')}>
            <span className="brandmark">KF</span>
            <span>
              <strong>KF Insight</strong>
              <small>Retail business intelligence</small>
            </span>
          </Link>
          <button
            className="menubutton"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Icon name="menu" />
          </button>
        </div>
        <nav aria-label="Main">
          {items
            .filter(([href]) => href !== '/reports' && href !== '/admin')
            .map(([href, label, icon]) => (
              <Link key={href} href={link(href)} {...current(href)}>
                <Icon name={icon} size={17} />
                <span>{label}</span>
              </Link>
            ))}
        </nav>
        <div className="sidebottom">
          <Link href="/reports" {...current('/reports')} className="side-button">
            Report center
          </Link>
          <Link href="/admin" {...current('/admin')} className="side-button dark">
            Admin upload center
          </Link>
        </div>
      </aside>
      <main className="workspace ov" id="main">
        <div className="topbar">
          <p className="breadcrumb">
            Pages <span>/</span> <b>{page}</b>
          </p>
          <form role="search" onSubmit={search}>
            <input type="search" name="q" placeholder="Search product or code" aria-label="Search products" />
          </form>
          <Link href={link('/') + '#alerts'} aria-label="Management alerts" title="Management alerts">
            <Bell size={18} />
          </Link>
          <Link href="/admin" aria-label="Admin settings" title="Admin settings">
            <Settings size={18} />
          </Link>
        </div>
        {children}
        <footer className="footer">
          KF Insight <span>•</span> Reports reflect the latest published source data.
        </footer>
      </main>
    </div>
  );
}
