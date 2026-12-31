'use client';
import ReportPage, { PartialNote } from './ReportPage';
import Kpis from './Kpis';
import ChartPanel, { filterSummary, leadCategory } from './ChartPanel';
import { TablePanel, tableReport } from './Panel';
import Performance from './Performance';
import { filterData, groups } from '../lib/insights.mjs';
import { kpis, grnReturns } from '../lib/analytics.mjs';
import { monthLabel } from '../lib/report-model.mjs';

const short = (m) => monthLabel(m).replace(' 20', ' ’');
const list = (rows) => rows.map(([label, v]) => ({ label: String(label), values: [v] }));

function Body({ data, m, f, toggle }) {
  if (!data.grn?.rows?.length)
    return (
      <section className="bi-box emptystate">
        <h2>No GRN data published</h2>
        <p>Upload the Purchase report in the admin upload center.</p>
      </section>
    );
  const suffix = [monthLabel(m.from) + ' - ' + monthLabel(m.to), filterSummary(f)].filter(Boolean).join(' - ');
  const returns = grnReturns(data, m.allGrn, m.months);
  const tracked = returns.filter((r) => r.returns !== null);
  const all = kpis(data, m, f);
  const cards = [
    all.find((c) => c.id === 'grn'),
    all.find((c) => c.id === 'avgGrn'),
    {
      id: 'returns',
      label: 'Supplier returns',
      value: tracked.length ? tracked.reduce((n, r) => n + r.returns, 0) : null,
      note: tracked.length
        ? tracked.length + ' of ' + m.months.length + ' months track returns'
        : 'Re-import Purchase workbooks to track returns',
      spark: returns.map((r) => r.returns),
    },
  ];
  const focus = f.month ? m.grn.filter((r) => r.month === f.month) : m.grn;
  const period = f.month ? monthLabel(f.month) : monthLabel(m.from) + ' – ' + monthLabel(m.to);
  const byCategory = groups(focus, 'report'),
    byDepartment = groups(focus, 'dept');
  const complete = returns.every((r) => r.returns !== null);
  const returnsReport = tableReport({
    title: 'GRN supplier returns' + (suffix ? ' - ' + suffix : ''),
    subtitle: 'Net received = gross received less supplier returns. N/A means the month was imported before returns were tracked.',
    headers: ['Gross received', 'Supplier returns', 'Net received'],
    noSum: complete ? [] : [0, 1],
    rows: returns.map((r) => ({
      label: monthLabel(r.month) + (r.partial ? ' (partial)' : ''),
      values: [r.gross, r.returns, r.net],
    })),
  });
  return (
    <>
      <Kpis cards={cards} variant="tile" />
      <PartialNote data={{ grn: data.grn, sales: { coverage: m.months.map((x) => ({ month: x, status: 'complete' })) } }} months={m.months} />
      <div className="bi-pair">
        <ChartPanel
          title="Monthly net GRN"
          note="Net received units, management scope"
          suffix={suffix}
          table={{ headers: ['Net GRN units'], rows: m.series.map((x) => ({ label: monthLabel(x.month), values: [x.received] })) }}
          chart={{ kind: 'column', names: ['Net GRN'], colors: ['--s1'], rows: m.series.map((x) => [short(x.month), x.received]), select: (_, __, i) => toggle('month', m.months[i]), selected: f.month ? [short(f.month)] : undefined }}
        />
        <ChartPanel
          title="Monthly supplier returns"
          note="Units returned to suppliers"
          suffix={suffix}
          table={{ headers: ['Returned units'], totals: complete ? undefined : false, rows: returns.map((r) => ({ label: monthLabel(r.month), values: [r.returns] })) }}
          chart={{ kind: 'column', names: ['Supplier returns'], colors: ['--s7'], rows: returns.map((r) => [short(r.month), r.returns]) }}
        />
        <ChartPanel
          title="GRN by category"
          note={'Units · ' + period}
          suffix={suffix}
          table={{ headers: ['Net GRN units'], rows: list(byCategory) }}
          chart={{ kind: 'rank', names: ['Units'], colors: ['--s1'], rows: byCategory, select: (n) => toggle('report', n), height: 300 }}
        />
        <ChartPanel
          title="GRN by department"
          note={'Top 12 · units · ' + period}
          suffix={suffix}
          table={{ headers: ['Net GRN units'], rows: list(byDepartment) }}
          chart={{ kind: 'rank', names: ['Units'], colors: ['--s1'], rows: byDepartment.slice(0, 12), select: (n) => toggle('department', n), height: 300 }}
        />
      </div>
      <h2 className="section-title">Department and category hierarchy</h2>
      <Performance data={filterData(data, f)} initialMode="grn" fixed categoryDownloads period={{ from: m.from, to: m.to }} filterNote={filterSummary(f)} lead={leadCategory(f)} />
      <TablePanel title="Supplier returns by month" note={complete ? 'All selected months track returns' : 'Some months do not track returns'} report={returnsReport} />
    </>
  );
}

export default function GrnReport() {
  return (
    <ReportPage section="GOODS RECEIVED" title="GRN analysis" description="Net receipts, supplier returns, monthly averages and department detail.">
      {(props) => <Body {...props} />}
    </ReportPage>
  );
}
