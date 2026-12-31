'use client';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import Shell from '../../components/Shell';
import ReportCenter from '../../components/ReportCenter';
import { useReports } from '../../components/useReports';
import { Freshness } from '../../components/ReportPage';

const PAGES = [
  ['/inventory', 'Stock report', 'Stock by category, department, brand and location'],
  ['/stock', 'Stock ageing', 'Category templates and the all-category ageing matrix'],
  ['/sales', 'Sales analysis', 'Sold quantities and location performance'],
  ['/grn', 'GRN analysis', 'Management and all-department receipts'],
  ['/comparison', 'GRN vs Sales', 'Matched-month comparison and percentages'],
  ['/cover', 'Stock vs Sales', 'Original template with cover days'],
];

export default function Reports() {
  const { data, error, loading, refresh, checkedAt } = useReports();
  return (
    <Shell>
      <div className="bi">
        <header className="bi-title">
          <div>
            <p className="eyebrow">REPORTS</p>
            <h1>Report center</h1>
            <p className="bi-sub">
              Preview a category report and download it as Excel, PDF, PNG or JPG.
            </p>
          </div>
          <button className="secondary" onClick={refresh}>
            <RefreshCw size={15} /> Refresh
          </button>
        </header>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {data?.updatedAt && <Freshness data={data} checkedAt={checkedAt} />}
        <nav className="report-links" aria-label="Report pages">
          {PAGES.map(([href, title, note]) => (
            <Link key={href} href={href}>
              <b>{title}</b>
              <span>{note}</span>
            </Link>
          ))}
        </nav>
        {loading ? (
          <div className="panel empty">Loading reports…</div>
        ) : (
          <ReportCenter reportData={data} />
        )}
      </div>
    </Shell>
  );
}
