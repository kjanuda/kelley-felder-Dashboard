'use client';
// Stock ageing page: the original report template plus charts and a full matrix.
import { useState } from 'react';
import ReportPage from './ReportPage';
import { Count } from './Motion';
import ChartPanel, { filterSummary } from './ChartPanel';
import AgeingDownload from './AgeingDownload';
import StockHistory from './StockHistory';
import Matrix from './Matrix';
import DepartmentCategoryAgeing from './DepartmentCategoryShare';
import { departmentLabel } from '../lib/ageing-layout.mjs';
import { linkedAgeingSummary, ALL_AGEING_DEPARTMENTS } from '../lib/department-category-share.mjs';
import { filterData, enrichRow, matches, groups, sum } from '../lib/insights.mjs';
import { pivot } from '../lib/analytics.mjs';
import { BANDS, CATEGORIES, canonicalCategory, dateLabel, mergedDepartment } from '../lib/report-model.mjs';

const AGE_COLORS = ['--a1', '--a2', '--a3', '--a4', '--a5', '--a6', '--a7', '--s7'];
const num = (n) => Math.round(n).toLocaleString('en-US');

function Body({ data, f, apply, toggle }) {
  const snapshots = data.stockSnapshots || [];
  const date = snapshots.some((s) => s.date === f.date) ? f.date : snapshots[0]?.date;
  const [chosen, setChosen] = useState('');
  const [combine, setCombine] = useState(false);
  if (!date)
    return (
      <section className="bi-box emptystate">
        <h2>No ageing report published</h2>
        <p>Upload the Stock Report with Launch Date in the admin upload center.</p>
      </section>
    );
  const filtered = filterData(data, f);
  const raw = filtered.stockSnapshots.find((s) => s.date === date).rows;
  const rows = raw.filter((r) => matches(r.ageBand, f.band));
  const enriched = rows.map(enrichRow);
  const suffix = filterSummary(f);
  const total = sum(rows);
  const stats = [
    ['Total ageing stock', total, 'Units as at ' + dateLabel(date), ''],
    ['Not launched', sum(rows.filter((r) => r.ageBand === 'Not Launched')), 'Launch date 1900/01/01', 'blue'],
    ['201–350 days', sum(rows.filter((r) => r.ageBand === '201–350 days')), 'Approaching 350 days', 'orange'],
    ['Older than 350 days', sum(rows.filter((r) => r.ageBand === '350+ days')), 'Needs attention', 'orange'],
  ];
  const bandRows = BANDS.map((b) => [b, sum(rows.filter((r) => r.ageBand === b))]);
  const categoryNames = groups(enriched, 'report').map(([n]) => n);
  const categoryRows = categoryNames.map((c) => [c, ...BANDS.map((b) => sum(enriched.filter((r) => r.report === c && r.ageBand === b)))]);
  const matrixRows = enriched.map((r, i) => ({ ...r, ageDept: departmentLabel(mergedDepartment(rows[i].department)) }));
  const matrix = pivot(matrixRows, ['ageDept', 'report'], BANDS, { column: 'ageBand' });
  const available = CATEGORIES.filter((c) => rows.some((r) => canonicalCategory(r.category) === c));
  const single = f.report?.length === 1 && CATEGORIES.includes(f.report[0]) ? f.report[0] : '';
  const category = chosen || single || available[0] || CATEGORIES[0];
  const scope=[f.department?.join(', '),f.location?.join(', ')].filter(Boolean).join(' / ');
  const linked=linkedAgeingSummary(rows,{date,category,requestedDepartment:f.ageShareDept||ALL_AGEING_DEPARTMENTS,combine,scope});
  const selectDepartment=(department)=>apply({ageShareDept:department});
  return (
    <>
      <div className="table-tools">
        <label>
          Stock as at{' '}
          <select value={date} onChange={(e) => apply({ date: e.target.value })}>
            {snapshots.map((s) => (
              <option key={s.date} value={s.date}>{dateLabel(s.date)}</option>
            ))}
          </select>
        </label>
        <small>{snapshots.length} snapshot(s) retained</small>
      </div>
      <div className="stats">
        {stats.map(([label, value, note, tone]) => (
          <div key={label} className={'stat ' + tone}>
            <div className="stat-label">{label}</div>
            <strong><Count value={value} format={num} /></strong>
            <small>{total > 0 && label !== 'Total ageing stock' ? ((value / total) * 100).toFixed(1) + '% · ' : ''}{note}</small>
          </div>
        ))}
      </div>
      <div className="bi-pair">
        <ChartPanel title="Units by ageing period" note="Click a period to filter" suffix={suffix}
          table={{ headers: ['Units'], rows: bandRows.map(([label, v]) => ({ label, values: [v] })) }}
          chart={{ kind: 'column', names: ['Units'], colors: ['--s1'], rows: bandRows, select: (n) => toggle('band', n), selected: f.band, height: 320 }} />
        <ChartPanel title="Stock ageing distribution" note="Ageing periods within each category" suffix={suffix}
          table={{ headers: BANDS, rows: categoryRows.map(([label, ...values]) => ({ label, values })) }}
          chart={{ kind: 'hstack', names: BANDS, colors: AGE_COLORS, rows: categoryRows, select: (n, band) => apply({ report: [n], band: [band] }), height: 320 }} />
      </div>
      <AgeingDownload category={category} select={setChosen} linked={linked}
        setCombine={setCombine} selectDepartment={selectDepartment} />
      <DepartmentCategoryAgeing date={date} rows={rows} filters={f} category={category}
        linked={linked} selectDepartment={selectDepartment} />
      <Matrix title={'All categories stock ageing as at ' + dateLabel(date)} note="Promotional departments B1 G1 PROMO, B1 G1 PROMO - KF and SALE ITEMS - FLAT PRICES are shown under 50% OFF."
        result={matrix} columns={BANDS} headers={BANDS} first="Department / category"
        filename={'Stock Ageing as at ' + dateLabel(date) + (suffix ? ' - ' + suffix : '')} />
    </>
  );
}

function AgeingViews(props){
 const [history,setHistory]=useState(false);
 return <>
  <div className="segmented sa-tabs" role="group" aria-label="Stock ageing view">
   <button className={!history?'on':''} aria-pressed={!history} onClick={()=>setHistory(false)}>Current ageing</button>
   <button className={history?'on':''} aria-pressed={history} onClick={()=>setHistory(true)}>Ageing history</button>
  </div>
  {history?<StockHistory kind="ageing" version={props.data.version}>{archived=><Body key={archived.date} {...props} data={archived} f={{...props.f,date:archived.date}}/>}</StockHistory>:<Body {...props}/>}
 </>;
}

export default function StockAgeing() {
  return (
    <ReportPage section="STOCK" title="Stock ageing" description="How long stock has been on hand, from the launch-date report." period={false}>
      {(props) => <AgeingViews {...props} />}
    </ReportPage>
  );
}
