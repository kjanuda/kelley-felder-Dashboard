'use client';
import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Download } from 'lucide-react';
import ReportPage from './ReportPage';
import ChartPanel, { filterSummary } from './ChartPanel';
import { Count } from './Motion';
import { compact } from './InsightChart';
import {
  COMPARISONS, clearances, drivers, forecast, productHealth, reorders, transfers,
} from '../lib/advanced.mjs';
import { makeMatcher } from '../lib/insights.mjs';
import { dateLabel, monthLabel } from '../lib/report-model.mjs';
import { listWorkbook } from '../lib/report-xlsx.mjs';

const TABS = [
  ['changed', 'What changed'],
  ['forecast', 'Forecast'],
  ['health', 'Product health'],
  ['actions', 'Actions'],
];
const DIMENSIONS = [
  ['report', 'Category'],
  ['dept', 'Department'],
  ['location', 'Location'],
  ['brand', 'Brand'],
];
const STATES = [
  ['out', 'Out of stock'],
  ['low', 'Running low'],
  ['healthy', 'Healthy'],
  ['excess', 'Too much'],
];
const CLASSES = [
  ['A', 'Best sellers', 'first 80% of units sold'],
  ['B', 'Steady sellers', 'next 15%'],
  ['C', 'Slow sellers', 'last 5%'],
];
const ROWS_SHOWN = 30;

const num = (n) => Math.round(n).toLocaleString('en-US');
const short = (n) => 'LKR ' + compact(n);
const signed = (n, format = num) => (n > 0 ? '+' : n < 0 ? '−' : '') + format(Math.abs(n));
const span = (months) =>
  months.length === 1
    ? monthLabel(months[0])
    : monthLabel(months[0]) + ' to ' + monthLabel(months.at(-1));
const days = (n) => (n === null ? 'No sales' : num(n) + ' days');

function download(filename, title, note, headers, rows) {
  const url = URL.createObjectURL(listWorkbook({ title, note, headers, rows }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[<>:"/\\|?*]/g, '-') + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function Stat({ label, value, format, note, tone }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong className={tone}>
        {value === null ? 'N/A' : <Count value={value} format={format} />}
      </strong>
      {note && <small>{note}</small>}
    </div>
  );
}

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} className={value === key ? 'on' : ''} aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function List({ title, note, headers, rows, file, empty }) {
  return (
    <section className="bi-box">
      <div className="bi-head">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        {!!rows.length && (
          <button className="secondary" onClick={() => download(file, title, note, headers, rows)}>
            <Download size={15} /> Excel
          </button>
        )}
      </div>
      {rows.length ? (
        <>
          <div className="tablewrap panel-table insight-table">
            <table aria-label={title}>
              <thead>
                <tr>
                  {headers.map((h) => (
                    <th scope="col" key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, ROWS_SHOWN).map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) =>
                      j === 0 ? (
                        <th scope="row" key={j}>{v}</th>
                      ) : (
                        <td key={j}>{typeof v === 'number' ? num(v) : v}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > ROWS_SHOWN && (
            <p className="bi-note">
              Showing {ROWS_SHOWN} of {num(rows.length)}. The Excel file has them all.
            </p>
          )}
        </>
      ) : (
        <div className="bi-empty short">{empty}</div>
      )}
    </section>
  );
}

function Changed({ data, m, f, toggle }) {
  const [compare, setCompare] = useState('month');
  const [by, setBy] = useState('report');
  const d = drivers(data, m.allSales, { to: f.to, compare, by, quantityOnly: true });
  const filterKey = by === 'dept' ? 'department' : by;
  const byName = DIMENSIONS.find(([k]) => k === by)[1].toLowerCase();
  return (
    <>
      <div className="insight-controls">
        <label>
          Compare with
          <select value={compare} onChange={(e) => setCompare(e.target.value)}>
            {Object.entries(COMPARISONS).map(([key, c]) => (
              <option key={key} value={key}>{c.label}</option>
            ))}
          </select>
        </label>
        <Segmented label="Break down by" options={DIMENSIONS} value={by} onChange={setBy} />
      </div>
      {d.unavailable ? (
        <section className="bi-box"><p className="bi-note">{d.unavailable}</p></section>
      ) : (
        <>
          <section className={'bi-box headline ' + (d.change < 0 ? 'down' : 'up')}>
            <i aria-hidden="true">{d.change < 0 ? <ArrowDownRight /> : <ArrowUpRight />}</i>
            <div>
              <h2>
                Sales {d.change < 0 ? 'fell' : d.change > 0 ? 'rose' : 'did not change'}
                {d.change !== 0 && ' by ' + num(Math.abs(d.change)) + ' units'}
                {d.percent !== null && d.change !== 0 && ' (' + Math.abs(d.percent).toFixed(1) + '%)'}
              </h2>
              <p>
                {span(d.now)}: <b>{num(d.amount) + ' units'}</b>. {span(d.before)}: <b>{num(d.previous) + ' units'}</b>.
              </p>
              <p>
                {d.up && <>Biggest rise: <b>{d.up.name}</b> ({signed(d.up.change) + ' units'}). </>}
                {d.down && <>Biggest fall: <b>{d.down.name}</b> ({signed(d.down.change) + ' units'}).</>}
              </p>
            </div>
          </section>
          <div className="stats three">
            <Stat label="Change in sold quantity" value={d.change} format={v => signed(v) + ' units'} tone={d.change < 0 ? 'bad' : 'good'} />
            <Stat label="Earlier sold quantity" value={d.previousQty} format={num} />
            <Stat label="Latest sold quantity" value={d.qty} format={num} />
          </div>
          <ChartPanel
            title={'What moved sales, by ' + byName}
            note={'Change in sold units, ' + span(d.now) + ' against ' + span(d.before) + '. Click a bar to filter.'}
            suffix={filterSummary(f)}
            chart={{
              kind: 'delta',
              names: ['Change'],
              rows: d.groups.map((g) => [g.name, Math.round(g.change)]),
              height: Math.max(260, d.groups.length * 38),
              select: (name) => name !== 'All others' && toggle(filterKey, name),
            }}
            table={{
              headers: ['Earlier qty', 'Latest qty', 'Change qty'],
              rows: d.all.map((g) => ({ label: g.name, values: [g.before, g.now, g.change] })),
            }}
          />
        </>
      )}
    </>
  );
}

function Forecast({ data, m, f }) {
  const [change, setChange] = useState(0);
  const r = useMemo(() => forecast(data, m.allSales, 3, true), [data, m.allSales]);
  if (r.unavailable)
    return <section className="bi-box"><p className="bi-note">{r.unavailable}</p></section>;
  const k = 1 + change / 100;
  const next = r.future.reduce((n, x) => n + x.value, 0) * k;
  const units = r.future.every((x) => x.qty !== null)
    ? (r.future.reduce((n, x) => n + x.qty, 0) / r.future.length) * k
    : null;
  const stock = m.date ? m.stock.reduce((n, x) => n + x.qty, 0) : null;
  const cover = stock !== null && units > 0 ? (stock * 30) / units : null;
  const shown = r.months.slice(-12),
    offset = r.months.length - shown.length;
  const rows = [
    ...shown.map((month, i) => {
      const v = Math.round(r.amounts[offset + i]),
        joint = i === shown.length - 1 ? v : null;
      return [monthLabel(month), v, joint, joint, joint];
    }),
    ...r.future.map((x) => [
      monthLabel(x.month), null, Math.round(x.value * k), Math.round(x.low * k), Math.round(x.high * k),
    ]),
  ];
  // The first forecast month is often already under way, so show what is recorded so far.
  const running = data.sales.coverage.find((c) => c.month === r.future[0].month);
  const soFar = running?.hasQty
    ? m.allSales.filter((x) => x.month === running.month).reduce((n, x) => n + x.qty, 0)
    : null;
  // Figures with the slider applied must never read as the forecast itself.
  const assumed = change === 0 ? null : signed(change, (v) => v + '%');
  return (
    <>
      <div className="stats three">
        <Stat label={monthLabel(r.future[0].month) + (assumed ? ' with your ' + assumed : ' sold units forecast')} value={r.future[0].value * k}
          format={num}
          note={'Likely range ' + num(r.future[0].low * k) + ' to ' + num(r.future[0].high * k)} />
        <Stat label={'Next 3 months (units)' + (assumed ? ' with your ' + assumed : '')} value={next} format={num}
          note={monthLabel(r.future[0].month) + ' to ' + monthLabel(r.future.at(-1).month)} />
        <Stat label="Typical error" value={r.errorPercent} format={(v) => '±' + v.toFixed(1) + '%'}
          tone={r.errorPercent > 25 ? 'bad' : undefined}
          note={'Measured on ' + r.testPoints + ' past forecasts'} />
      </div>
      {soFar !== null && (
        <p className="datanote">
          <span>
            {monthLabel(running.month)} is not complete yet. Recorded so far
            {running.through ? ' (to ' + dateLabel(running.through) + ')' : ''}: <b>{num(soFar) + ' units'}</b>.
          </span>
        </p>
      )}
      <ChartPanel
        title={'Sold quantity: actual and ' + (assumed ? 'what-if ' + assumed : 'forecast')}
        note={'Estimate from complete months to ' + monthLabel(r.months.at(-1)) + ' (the month filters do not change it). Method: ' + r.method + '.'}
        suffix={filterSummary(f)}
        chart={{ kind: 'forecast', names: ['Actual', assumed ? 'What-if' : 'Forecast'], rows, height: 320 }}
        table={{
          headers: [(assumed ? 'What-if ' + assumed : 'Forecast') + ' qty', 'Low qty', 'High qty'],
          totals: false,
          rows: r.future.map((x) => ({
            label: monthLabel(x.month),
            values: [x.value, x.low, x.high].map((v) => Math.round(v * k)),
          })),
        }}
      />
      <section className="bi-box whatif">
        <div className="bi-head">
          <div>
            <h2>What if demand changes?</h2>
            <small>Your own assumption, applied to the forecast above.</small>
          </div>
        </div>
        <label>
          <span>Demand {change === 0 ? 'as forecast' : signed(change, (v) => v + '%')}</span>
          <input type="range" min="-30" max="50" step="5" value={change}
            onChange={(e) => setChange(Number(e.target.value))} />
        </label>
        <p>
          {cover === null ? (
            'Stock cover needs a stock report and sales quantities.'
          ) : (
            <>
              Current stock of <b>{num(stock)} units</b> would last about <b>{num(cover)} days</b> at{' '}
              <b>{num(units)} units</b> a month.
            </>
          )}
        </p>
      </section>
      <p className="bi-note">
        A forecast is not a promise. It does not know about promotions, holidays that move, price
        changes or stock running out, and the real error can be larger than the one shown.
      </p>
    </>
  );
}

const productRow = (p) => [p.name + ' (' + p.sku + ')', p.report, p.stock, p.s90, days(p.cover)];
const PRODUCT_HEADERS = ['Product', 'Category', 'Stock', 'Sold (90 days)', 'Cover'];

function Health({ health, target, excess, note }) {
  const [cell, setCell] = useState('A:low');
  const [cls, state] = cell.split(':');
  const picked = health.list
    .filter((p) => p.abc === cls && p.state === state)
    .sort((a, b) => b.s90 - a.s90 || b.stock - a.stock);
  const idle = health.matrix['N:idle'] || { products: 0, units: 0 };
  const title =
    cls === 'N'
      ? 'Stock with no sales in 90 days'
      : CLASSES.find(([k]) => k === cls)[1] + ': ' + STATES.find(([k]) => k === state)[1].toLowerCase();
  return (
    <>
      <section className="bi-box">
        <div className="bi-head">
          <div>
            <h2>How healthy is each product?</h2>
            <small>
              Number of products. Running low is under {target} days of cover; too much is over {excess} days. Click a box.
            </small>
          </div>
        </div>
        <div className="abc" role="group" aria-label="Product health">
          <span />
          {STATES.map(([k, label]) => (
            <span key={k} className="abc-col">{label}</span>
          ))}
          {CLASSES.map(([c, label, hint]) => [
            <span key={c} className="abc-row">
              <b>{label}</b>
              <small>{hint}</small>
            </span>,
            ...STATES.map(([s]) => {
              const x = health.matrix[c + ':' + s] || { products: 0, units: 0 };
              const key = c + ':' + s;
              return (
                <button key={key} className={'abc-cell ' + s + (cell === key ? ' on' : '') + (x.products ? '' : ' none')}
                  aria-pressed={cell === key} onClick={() => setCell(key)}>
                  <strong>{num(x.products)}</strong>
                  <small>{num(x.units)} units in stock</small>
                </button>
              );
            }),
          ])}
        </div>
        <button className={'abc-idle' + (cls === 'N' ? ' on' : '')} aria-pressed={cls === 'N'} onClick={() => setCell('N:idle')}>
          No sales in 90 days: <b>{num(idle.products)} products</b>, {num(idle.units)} units
        </button>
      </section>
      <List title={title} note={note} headers={PRODUCT_HEADERS} rows={picked.map(productRow)}
        file={'Product health - ' + title} empty="No products in this box." />
      <div className="insight-pair">
        {[
          ['Selling faster', health.rising],
          ['Slowing down', health.fading],
        ].map(([heading, list]) => (
          <section className="bi-box movers" key={heading}>
            <div className="bi-head">
              <div>
                <h2>{heading}</h2>
                <small>Last 30 days against the 60 days before</small>
              </div>
            </div>
            {list.length ? (
              <ul>
                {list.map((p) => (
                  <li key={p.sku}>
                    <span>
                      <b title={p.name + ' (' + p.sku + ')'}>{p.name}</b>
                      <small>{p.sku} · {num(p.s30)} sold in 30 days, {num(p.s90 - p.s30)} in the 60 before</small>
                    </span>
                    <em className={p.momentum > 0 ? 'good' : 'bad'}>{signed(p.momentum, (v) => Math.round(v) + '%')}</em>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="bi-empty short">No clear movers</div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function Actions({ health, moves, unknown, target, hasValue, note, where }) {
  const [view, setView] = useState('move');
  const order = reorders(health.list, target),
    clear = clearances(health.list);
  const clearValue = clear.reduce((n, p) => n + p.value, 0),
    clearUnits = clear.reduce((n, p) => n + p.stock, 0);
  return (
    <>
      <Segmented label="Action list" value={view} onChange={setView}
        options={[
          ['move', 'Transfer between locations (' + num(moves.length) + ')'],
          ['order', 'Reorder (' + num(order.length) + ')'],
          ['clear', 'Clear (' + num(clear.length) + ')'],
        ]} />
      {view === 'move' && (
        <>
          <List title="Suggested transfers" file="Suggested transfers"
            note={'Brings a location up to ' + target + ' days of cover from another location’s surplus. ' + note}
            headers={['Product', 'From', 'To', 'Move units', 'Stock at From', 'Stock at To', 'Sold at To (90 days)']}
            rows={moves.map((x) => [x.name + ' (' + x.sku + ')', x.from, x.to, x.qty, x.fromStock, x.toStock, x.toSold])}
            empty="No location is short of something another location has spare." />
          <p className="bi-note">
            Check sizes, colours, what is already on the way and transport before moving anything. A
            location that sold none in 90 days can be asked to give all of its stock, including new
            arrivals or display pieces.
            {!!unknown.length && ' Left out because they have no stock rows: ' + unknown.join(', ') + '.'}
          </p>
        </>
      )}
      {view === 'order' && (
        <>
          <List title="Products to reorder" file="Products to reorder"
            note={'Units needed for ' + target + ' days of cover, counting stock in ' + where + '. ' + note}
            headers={[...PRODUCT_HEADERS, 'Units needed']}
            rows={order.map((p) => [...productRow(p), p.order])}
            empty="Every selling product has enough stock for this target." />
          <p className="bi-note">
            This is not a purchase order. It does not know about open orders, supplier lead times or
            products that are being discontinued.
          </p>
        </>
      )}
      {view === 'clear' && (
        <>
          <div className="stats three">
            <Stat label="Products to review" value={clear.length} format={num} />
            <Stat label="Units held" value={clearUnits} format={num} />
            <Stat label="Value at selling price" value={hasValue ? clearValue : null} format={short}
              note={hasValue ? 'Not cost price' : 'The stock report has no selling value'} />
          </div>
          <List title="Stock to clear" file="Stock to clear"
            note={'No sales in 90 days, or more stock than the overstock limit. ' + note}
            headers={[...PRODUCT_HEADERS, 'Value at selling price (LKR)']}
            rows={clear.map((p) => [...productRow(p), hasValue ? Math.round(p.value) : 'N/A'])}
            empty="Nothing needs clearing." />
          <p className="bi-note">New arrivals can appear here, because the stock report has no launch date.</p>
        </>
      )}
    </>
  );
}

function Body({ data, base, m, f, toggle }) {
  const [tab, setTab] = useState('changed');
  const [target, setTarget] = useState(30);
  const excess = m.settings.high;
  const ready = !!(m.available && data.inventory?.sku && data.rolling?.sku);
  const health = useMemo(
    () => (ready ? productHealth(m.stock, m.sold, { target, excess }) : null),
    [ready, m.stock, m.sold, target, excess],
  );
  // Transfers need every location, so the location filter is applied to the result.
  const transfer = useMemo(() => {
    if (!ready) return null;
    const ok = makeMatcher({ ...f, location: [] });
    const all = transfers(base.stock.filter(ok), base.sold.filter(ok), { target });
    const at = f.location?.length ? new Set(f.location) : null;
    return { ...all, moves: at ? all.moves.filter((x) => at.has(x.from) || at.has(x.to)) : all.moves };
  }, [ready, base, f, target]);
  const gap = ready ? Math.abs(Date.parse(m.date) - Date.parse(m.end)) / 86400000 : 0;
  const note = ready
    ? 'Stock as at ' + dateLabel(m.date) + ', sales for 90 days to ' + dateLabel(m.end) + '.'
    : '';
  return (
    <>
      <div className="insight-tabs">
        <Segmented label="Insight" options={TABS} value={tab} onChange={setTab} />
        {(tab === 'health' || tab === 'actions') && ready && (
          <label>
            Target cover
            <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {[14, 30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>{d} days</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tab === 'changed' && <Changed {...{ data, m, f, toggle }} />}
      {tab === 'forecast' && <Forecast {...{ data, m, f }} />}
      {(tab === 'health' || tab === 'actions') &&
        (!ready ? (
          <section className="bi-box">
            <p className="bi-note">
              Publish an Inventory report and 90 days of Sales, both with product codes and
              quantities, to see this.
            </p>
          </section>
        ) : (
          <>
            {gap > 7 && (
              <p className="datanote">
                Stock and sales are {Math.round(gap)} days apart, so these results may be out of date.
              </p>
            )}
            {tab === 'health' ? (
              <Health {...{ health, target, excess, note }} />
            ) : (
              <Actions {...{ health, target, note }} moves={transfer.moves} unknown={transfer.unknown}
                where={f.location?.length ? f.location.join(', ') + ' only' : 'all locations'}
                hasValue={!!data.inventory.value} />
            )}
          </>
        ))}
    </>
  );
}

export default function SmartInsights() {
  return (
    <ReportPage title="Insights" description="What changed, what is likely next and what to do about it.">
      {(props) => <Body {...props} />}
    </ReportPage>
  );
}
