'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Bookmark, Link2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import Slicer from './Slicer';
import { toQuery, setSearch } from './useFilters';
import { previousMonth, currentCompleteMonth } from '../lib/performance-model.mjs';
import { SALES_PRESETS, dateText, validDate } from '../lib/sales-range.mjs';
import { monthLabel, monthRange } from '../lib/report-model.mjs';

const SLICERS = [
  ['report', 'Category'],
  ['department', 'Department'],
  ['location', 'Location'],
  ['brand', 'Brand'],
  ['price', 'Price group'],
  ['category', 'Source category'],
];
const STORE = 'kf-views';
const readViews = () => {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(list) ? list.filter((v) => v?.name && typeof v.query === 'string') : [];
  } catch {
    return [];
  }
};

function SavedViews({ f }) {
  const [views, setViews] = useState([]),
    [name, setName] = useState('');
  const router = useRouter(),
    path = usePathname();
  useEffect(() => setViews(readViews()), []);
  const store = (next) => {
    setViews(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {}
  };
  return (
    <details className="menu">
      <summary className="secondary">
        <Bookmark size={15} /> Saved views
      </summary>
      <div className="menu-pop views">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            store([
              ...views.filter((v) => v.name !== name.trim()),
              { name: name.trim(), path, query: toQuery(f) },
            ]);
            setName('');
          }}
        >
          <input
            aria-label="Name for this view"
            placeholder="Name this view"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="primary">Save</button>
        </form>
        {views.map((v) => (
          <div key={v.name} className="view-row">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.closest('details').open = false;
                if (v.path === path) setSearch(v.query);
                else router.push(v.path + (v.query ? '?' + v.query : ''));
              }}
            >
              {v.name}
            </button>
            <button
              type="button"
              aria-label={'Delete ' + v.name}
              onClick={() => store(views.filter((x) => x !== v))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {!views.length && <small>Views are saved in this browser only.</small>}
      </div>
    </details>
  );
}

export function ShareButton() {
  const [state, setState] = useState('');
  return (
    <span className="share">
      <button
        className="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(location.href);
            setState('copied');
            setTimeout(() => setState(''), 2500);
          } catch {
            setState('manual');
          }
        }}
      >
        <Link2 size={15} /> {state === 'copied' ? 'Link copied' : 'Share'}
      </button>
      {state === 'manual' && (
        <input
          readOnly
          aria-label="Link to this view"
          value={location.href}
          onFocus={(e) => e.target.select()}
          autoFocus
        />
      )}
    </span>
  );
}

function SalesDates({ f, apply, max }) {
  const [from,setFrom]=useState(f.saleFrom),[to,setTo]=useState(f.saleTo),[error,setError]=useState('');
  useEffect(()=>{setFrom(f.saleFrom);setTo(f.saleTo);setError('');},[f.saleFrom,f.saleTo]);
  const choose = preset => apply({salesPreset:String(preset),saleFrom:'',saleTo:'',from:'',to:'',month:''});
  const submit = e => {
    e.preventDefault();
    if(!validDate(from)||!validDate(to)||from>to){setError('Select valid From and To dates.');return;}
    if(max&&to>max){setError('To date must not be after the latest published sales date.');return;}
    try {monthRange(from.slice(0,7),to.slice(0,7),36);} catch(err){setError(err.message);return;}
    setError('');apply({salesPreset:'custom',saleFrom:from,saleTo:to,from:from.slice(0,7),to:to.slice(0,7),month:''});
  };
  const days=Math.round((Date.parse(f.saleTo)-Date.parse(f.saleFrom))/86400000)+1;
  return <section className="sales-date-control" aria-label="Sales date range">
    <div className="sales-date-title"><div><strong>Sales date range</strong><small>{dateText(f.saleFrom)} – {dateText(f.saleTo)} · {days} days</small></div>
      <div className="segmented" role="group" aria-label="Date presets">{SALES_PRESETS.map(n=><button type="button" key={n} className={f.salesPreset===String(n)?'on':''} aria-pressed={f.salesPreset===String(n)} onClick={()=>choose(n)} title={'Last '+n+' completed calendar '+(n===1?'month':'months')}>Last {n} {n===1?'month':'months'}</button>)}</div>
    </div>
    <form className="sales-custom-range" onSubmit={submit}>
      <label>From date<input type="date" aria-label="From date" value={from||''} max={to||max} onChange={e=>setFrom(e.target.value)} required /></label>
      <label>To date<input type="date" aria-label="To date" value={to||''} min={from} max={max} onChange={e=>setTo(e.target.value)} required /></label>
      <button className="primary" type="submit">Apply dates</button>
      {f.salesPreset==='custom'&&<span className="badge">Custom range</span>}
      {error&&<p role="alert">{error}</p>}
    </form>
    
  </section>;
}

export default function FilterBar({ base, m, f, apply, reset, period = true, hide = [], last12Sales = false, salesMax }) {
  const [open, setOpen] = useState(false);
  const options = useMemo(() => {
    const rows = [base.sales, base.grn, base.stock, base.ageing, base.sold];
    return Object.fromEntries(
      SLICERS.map(([key]) => {
        const values = new Set();
        const field = key === 'department' ? 'dept' : key;
        for (const list of rows) for (const r of list) if (r[field]) values.add(r[field]);
        return [key, [...values].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))];
      }),
    );
  }, [base]);
  const chips = [
    ...SLICERS.flatMap(([key, label]) =>
      (f[key] || []).map((value) => ({
        key: key + value,
        label: label + ': ' + value,
        remove: () => apply({ [key]: f[key].filter((v) => v !== value) }),
      })),
    ),
    ...(f.band || []).map((value) => ({
      key: 'band' + value,
      label: 'Ageing: ' + value,
      remove: () => apply({ band: f.band.filter((v) => v !== value) }),
    })),
    ...(f.month
      ? [{ key: 'month', label: 'Month: ' + monthLabel(f.month), remove: () => apply({ month: '' }) }]
      : []),
  ];
  const active = chips.length + (!last12Sales && (f.from || f.to) ? 1 : 0);
  return (
    <section className="filterbar" aria-label="Filters">
      {last12Sales&&m&&<SalesDates f={f} apply={apply} max={salesMax}/>}
      <div className="filterbar-top">
        <button className="secondary filter-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={15} /> Filters{active ? ' (' + active + ')' : ''}
        </button>
        <div className={'filter-fields' + (open ? ' open' : '')}>
          {period && m && !last12Sales && (
            <>
              <label className="month">
                <span>From month</span>
                <input
                  type="month"
                  value={m.from}
                  readOnly={last12Sales}
                  onChange={(e) => {
                    const from = e.target.value;
                    if (!from) return;
                    // The store retains up to 36 months; reset returns to the default 12.
                    const max = previousMonth(from, -35);
                    apply({ from, to: m.to < from ? from : m.to > max ? max : m.to, month: '' });
                  }}
                />
              </label>
              <label className="month">
                <span>To month</span>
                <input
                  type="month"
                  value={m.to}
                  max={last12Sales ? currentCompleteMonth() : undefined}
                  onChange={(e) => {
                    const to = e.target.value;
                    if (!to) return;
                    const min = previousMonth(to, 35);
                    apply({ to, from: m.from > to ? previousMonth(to,11) : m.from < min ? min : m.from, month: '' });
                  }}
                />
              </label>
            </>
          )}
          {SLICERS.filter(([key]) => !hide.includes(key)).map(([key, label]) => (
            <Slicer
              key={key}
              label={label}
              options={options[key]}
              selected={f[key]}
              onChange={(values) => apply({ [key]: values })}
            />
          ))}
        </div>
        <div className="filter-actions">
          <button className="secondary" onClick={reset}>
            <RotateCcw size={14} /> Reset all
          </button>
          <SavedViews f={f} />
          <ShareButton />
        </div>
      </div>
      {!!chips.length && (
        <div className="chips">
          {chips.map((c) => (
            <button key={c.key} onClick={c.remove} aria-label={'Remove filter ' + c.label}>
              {c.label} <X size={12} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
