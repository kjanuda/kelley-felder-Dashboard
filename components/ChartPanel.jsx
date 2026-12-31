'use client';
import { useRef } from 'react';
import Panel, { tableReport } from './Panel';
import InsightChart from './InsightChart';

export function filterSummary(f) {
  const names = { report: 'categories', department: 'departments', brand: 'brands',
    category: 'source categories', location: 'locations', price: 'price groups', band: 'ageing bands' };
  return Object.keys(names)
    .flatMap((k) =>
      f[k]?.length ? [f[k].length > 2 ? f[k].length + ' ' + names[k] : f[k].join(', ')] : [],
    )
    .join(' - ');
}

// The single selected category, used to lead export file names.
export const leadCategory = (f) => (f.report?.length === 1 ? f.report[0] : '');

export default function ChartPanel({ title, note, href, wide, table, chart, actions, suffix, footer, children }) {
  const ref = useRef(null);
  const report =
    table &&
    tableReport({
      ...table,
      title: title + (suffix ? ' - ' + suffix : ''),
      subtitle: table.subtitle || note,
    });
  return (
    <Panel {...{ title, note, href, wide, actions, report, footer }} chartRef={ref}>
      <InsightChart chartRef={ref} label={title} {...chart} />
      {children}
    </Panel>
  );
}
