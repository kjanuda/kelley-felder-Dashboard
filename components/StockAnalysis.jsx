'use client';
// The Stock analysis report: an animated, clickable reading of the current inventory.
import { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, X } from 'lucide-react';
import { Count } from './Motion';
import { filterSummary } from './ChartPanel';
import { analyseStock, topWithRest, COVER_BANDS } from '../lib/stock-analysis.mjs';
import { downloadStockPdf, saveBlob } from '../lib/stock-report-pdf.mjs';
import { listWorkbook } from '../lib/report-xlsx.mjs';
import { dateLabel } from '../lib/report-model.mjs';

const num = (n) =>
  n === null || n === undefined
    ? 'N/A'
    : (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
const pct = (n) => (n > 0 && n < 0.05 ? '<0.1' : n.toFixed(1)) + '%';
const SLICES = ['--s1', '--s2', '--s3', '--s4'];
const BAND_COLORS = { d30: '#1b6e34', d90: '#43a047', d180: '#a5d6a7', over: '#f2a600', none: '#d64545' };
const stagger = (i) => Math.min(i, 14) * 55 + 'ms';
const SHOWN = 12;

// Horizontal bars that grow when the card scrolls into view.
function Bars({ list, select, selected, color = '--s1', value = (g) => g.units }) {
  const max = Math.max(1, ...list.map((g) => Math.abs(value(g))));
  return (
    <ul className="sa-bars">
      {list.map((g, i) => {
        const inner = (
          <>
            <span className="sa-name">{g.name === '50% Off' ? 'Discounted' : g.name}</span>
            <span className="sa-track">
              <i
                style={{
                  '--w': (Math.abs(value(g)) * 100) / max + '%',
                  '--d': stagger(i),
                  '--c': g.rest ? '#b6bcc6' : `var(${color})`,
                }}
              />
            </span>
            <b>{num(value(g))}</b>
            {g.share !== undefined && <em>{pct(g.share)}</em>}
          </>
        );
        const on = selected === g.name;
        return (
          <li key={g.name} className={(selected && !on ? 'dim' : '') + (on ? ' on' : '')}>
            {select && !g.rest ? (
              <button type="button" onClick={() => select(g.name)} aria-pressed={on}>
                {inner}
              </button>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Donut({ list, total, caption, select, selected }) {
  let before = 0;
  const color = (g, i) => (g.rest ? '#b6bcc6' : `var(${SLICES[i]})`);
  return (
    <div className="sa-donut">
      <div className="sa-ring">
        <svg viewBox="0 0 42 42" role="img" aria-label={'Stock share: ' + list.map((g) => g.name + ' ' + pct(g.share)).join(', ')}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#eef0f3" strokeWidth="5.4" />
          {list.map((g, i) => {
            const start = before;
            before += g.share;
            return (
              <circle
                key={g.name}
                className={'seg' + (selected && selected !== g.name ? ' dim' : '')}
                cx="21"
                cy="21"
                r="15.9155"
                fill="none"
                stroke={color(g, i)}
                strokeWidth="5.4"
                strokeDasharray={Math.max(g.share - 0.35, 0.05) + ' ' + (100 - Math.max(g.share - 0.35, 0.05))}
                strokeDashoffset={25 - start}
                style={{ transitionDelay: i * 180 + 'ms' }}
                onClick={g.rest || !select ? undefined : () => select(g.name)}
              >
                <title>{g.name + ': ' + num(g.units) + ' units (' + pct(g.share) + ')'}</title>
              </circle>
            );
          })}
        </svg>
        <div className="sa-centre">
          <strong>
            <Count value={total} format={num} />
          </strong>
          <span>{caption}</span>
        </div>
      </div>
      <ul className="sa-legend">
        {list.map((g, i) => (
          <li key={g.name}>
            <i style={{ background: color(g, i) }} />
            <span>{g.name}</span>
            <b>{pct(g.share)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Card({ title, note, wide, children }) {
  return (
    <section className={'bi-box sa-card' + (wide ? ' wide' : '')}>
      <h2>{title}</h2>
      {note && <p className="bi-note">{note}</p>}
      {children}
    </section>
  );
}

function HeatMap({ heat, label }) {
  return (
    <div className="sa-scroll">
      <table className="sa-heat">
        <thead>
          <tr>
            <th scope="col">{label}</th>
            {heat.columns.map((c) => (
              <th scope="col" key={c}>{c === 'OTHER' ? 'Other locations' : c}</th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {heat.rows.map((row, i) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              {row.values.map((v, j) => {
                const strength = v > 0 ? 0.08 + 0.84 * Math.sqrt(v / heat.max) : 0;
                return (
                  <td
                    key={heat.columns[j]}
                    className={v < 0 ? 'neg' : strength > 0.55 ? 'deep' : ''}
                    style={{ '--a': strength.toFixed(3), '--d': (i + j) * 45 + 'ms' }}
                  >
                    {v === 0 ? '·' : num(v)}
                  </td>
                );
              })}
              <td className="total">{num(row.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Styles({ list, total, label }) {
  const max = Math.max(1, ...list.map((s) => s.units));
  const sales = list.some((s) => s.sold !== null);
  return (
    <div className="sa-scroll">
      <table className="sa-table">
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">{label}</th>
            <th scope="col" className="r">Stock</th>
            <th scope="col" className="r">Share</th>
            <th scope="col" className="r">Locations</th>
            {sales && <th scope="col" className="r">Sold 90 days</th>}
            {sales && <th scope="col" className="r">Days of cover</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((s, i) => (
            <tr key={(s.code || '') + s.name}>
              <th scope="row">
                <span className="sa-rank">{i + 1}</span>
                <span>
                  {s.name}
                  {s.code && s.code !== s.name && <small>{s.code}</small>}
                </span>
              </th>
              <td>{s.sub}</td>
              <td className="r">
                <span className="sa-cell">
                  <span className="sa-mini">
                    <i style={{ '--w': (s.units * 100) / max + '%', '--d': stagger(i) }} />
                  </span>
                  <b>{num(s.units)}</b>
                </span>
              </td>
              <td className="r">{total > 0 ? pct((s.units * 100) / total) : 'N/A'}</td>
              <td className="r">{s.locations}</td>
              {sales && <td className="r">{num(s.sold)}</td>}
              {sales && (
                <td className="r">
                  {s.cover === null ? <span className="sa-flag">No sales</span> : num(s.cover)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function negativeExcel(a) {
  saveBlob(
    listWorkbook({
      title: 'Negative stock balances as at ' + dateLabel(a.date),
      note: a.detailed
        ? 'Every source row below zero, added up by product and location.'
        : 'Net balances below zero by product and location. Re-upload the stock file to include every negative row.',
      headers: ['Location', 'Department', a.subLabel, 'Supplier', 'Product code', 'Product name', 'Negative units', 'Negative rows', 'Net units'],
      rows: a.negative.lines.map((r) => [r.location, r.dept, r.sub, r.supplier, r.sku, r.name, r.neg, r.negRows, r.qty]),
    }),
    'Negative stock ' + a.date + '.xlsx',
  );
}

export default function StockAnalysis({ data, f, toggle }) {
  const [focus, setFocus] = useState({}),
    [every, setEvery] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const a = useMemo(() => analyseStock(data, f, focus), [data, f, focus]);
  if (!a)
    return (
      <section className="bi-box emptystate">
        <h2>Upload the Inventory report to see this analysis</h2>
        <p>The stock analysis is built from the current Inventory upload.</p>
      </section>
    );
  const narrow = (key) => (name) =>
    setFocus((old) => ({ ...old, [key]: old[key] === name ? undefined : name }));
  const chips = [
    [a.subLabel, 'sub', focus.sub],
    ['Supplier', 'supplier', focus.supplier],
  ].filter((c) => c[2]);
  const scope = [filterSummary(f), ...chips.map(([label, , v]) => label + ': ' + v)].filter(Boolean).join(' · ');
  const pdf = async () => {
    setBusy(true);
    setError('');
    try {
      await downloadStockPdf(a, { scope });
    } catch (e) {
      setError(e.message || 'Could not create the PDF.');
    } finally {
      setBusy(false);
    }
  };
  const k = a.kpis;
  const idle = a.movement?.bands.none;
  const tiles = [
    ['Net stock units', k.net, 'Positive less negative', 'hero'],
    ['Positive balances', k.positive, 'Units on hand above zero'],
    ['Negative balances', k.negative, k.negativeRows ? num(k.negativeRows) + (a.detailed ? ' rows below zero' : ' product and location balances') : 'Nothing below zero', k.negative < 0 ? 'bad' : ''],
    ['Products in stock', k.products, 'With a positive balance'],
    [a.hasSub ? 'Sub categories' : 'Source categories', k.subs, 'With stock'],
    ['Locations', k.locations, 'Holding stock'],
    ['Days of cover', a.movement?.cover ?? null, a.movement ? 'Products in stock, at their 90-day rate' : 'Needs product codes and sales', 'blue'],
    ['No sales in 90 days', idle ? idle.units : null, idle && a.movement.units > 0 ? pct((idle.units * 100) / a.movement.units) + ' of coded stock' : 'Needs product codes and sales', 'orange'],
  ];
  const subTop = topWithRest(a.subs, 4);
  const suppliers = topWithRest(a.suppliers, 10);
  const places = a.locations.filter((g) => g.units !== 0);
  return (
    <div className="sa">
      <section className="bi-box sa-head">
        <div>
          <h2>Stock analysis report</h2>
          <p className="bi-note">
            Stock as at {dateLabel(a.date)}
            {a.salesEnd ? ' · sales for 90 days to ' + dateLabel(a.salesEnd) : ''}
            {scope ? ' · ' + scope : ' · all stock'}
          </p>
        </div>
        <div className="sa-actions">
          <button className="primary" onClick={pdf} disabled={busy || a.empty}>
            <Download size={15} /> {busy ? 'Preparing…' : 'Download PDF report'}
          </button>
          <button className="secondary" onClick={() => negativeExcel(a)} disabled={!a.negative.lines.length}>
            <FileSpreadsheet size={15} /> Negative stock (Excel)
          </button>
        </div>
        {!!chips.length && (
          <div className="chips sa-chips">
            {chips.map(([label, key, v]) => (
              <button key={key} onClick={() => narrow(key)(v)}>
                {label}: {v} <X size={12} />
              </button>
            ))}
          </div>
        )}
      </section>
      {error && <div className="alert" role="alert">{error}</div>}
      {!!a.missing.length && (
        <div className="alert" role="alert">
          <AlertTriangle size={14} /> Sales include {a.missing.join(', ')}, but the current stock file has no
          stock for {a.missing.length > 1 ? 'these categories' : 'this category'}. If only some categories
          were uploaded, publish the full stock export.
        </div>
      )}
      {(!a.hasSub || !a.hasSupplier || !a.detailed) && (
        <p className="datanote">
          <AlertTriangle size={14} />{' '}
          {[
            !a.hasSub && 'Sub category is not in this upload, so source categories are shown.',
            !a.hasSupplier && 'Supplier is not in this upload.',
            !a.detailed && 'Negative balances are netted by product and location.',
          ].filter(Boolean).join(' ')}{' '}
          Upload the Inventory file again and check the column mapping.
        </p>
      )}
      {a.empty ? (
        <section className="bi-box emptystate">
          <h2>No stock matches this selection</h2>
          <p>Clear a filter to see the report.</p>
        </section>
      ) : (
        <>
          <div className="sa-kpis">
            {tiles.map(([label, value, note, tone]) => (
              <div className={'stat ' + (tone || '')} key={label}>
                <div className="stat-label">{label}</div>
                <strong>
                  <Count value={value === null ? null : Math.round(value)} format={num} />
                </strong>
                <small>{note}</small>
              </div>
            ))}
          </div>
          <section className="bi-box sa-card">
            <h2>Key findings</h2>
            <ol className="sa-findings">
              {a.findings.map((x, i) => (
                <li key={x.title} className={x.tone} style={{ '--d': i * 110 + 'ms' }}>
                  <b>{x.title}</b>
                  <span>{x.text}</span>
                </li>
              ))}
            </ol>
          </section>

          <Card title={'Stock by ' + a.subLabel.toLowerCase()} note="Click a name to narrow the whole report to it.">
            <div className="sa-split">
              <Donut list={subTop} total={k.net} caption="net units" select={narrow('sub')} selected={focus.sub} />
              <div>
                <Bars list={every ? a.subs : a.subs.slice(0, SHOWN)} select={narrow('sub')} selected={focus.sub} />
                {a.subs.length > SHOWN && (
                  <button className="secondary sa-more" onClick={() => setEvery(!every)} aria-expanded={every}>
                    {every ? 'Show the top ' + SHOWN : 'Show all ' + num(a.subs.length)}
                  </button>
                )}
              </div>
            </div>
          </Card>

          <div className="bi-pair sa-even">
            <Card title="Locations" note={places.length + ' locations · click to filter the dashboard'}>
              <Bars list={places} color="--s2" select={(n) => toggle('location', n)} />
            </Card>
            <Card title="Supplier mix" note={a.hasSupplier ? 'Ten largest · click to narrow the report' : null}>
              {a.hasSupplier ? (
                <Bars list={suppliers} color="--s6" select={narrow('supplier')} selected={focus.supplier} />
              ) : (
                <p className="bi-note">Map the Supplier column at the next Inventory upload to see this.</p>
              )}
            </Card>
          </div>

          <div className="bi-pair sa-even">
            <Card title="Department mix" note="Click to filter the dashboard">
              <Bars list={a.departments.filter((g) => g.units !== 0)} color="--s4" select={(n) => toggle('department', n)} />
            </Card>
            <Card title="Normal and discounted">
              <div className="sa-strip">
                {a.price.filter((g) => g.units > 0).map((g) => (
                  <button key={g.name} className={g.name === 'Normal' ? 'normal' : 'offer'} style={{ '--w': g.share + '%' }} onClick={() => toggle('price', g.name)} aria-label={'Filter: ' + (g.name === 'Normal' ? 'Normal' : 'Discounted')}>
                    <span />
                  </button>
                ))}
              </div>
              <dl className="sa-keys">
                {a.price.map((g) => (
                  <div key={g.name} className={g.name === 'Normal' ? 'normal' : 'offer'}>
                    <dt>{g.name === 'Normal' ? 'Normal' : 'Discounted'}</dt>
                    <dd>
                      {num(g.units)} <em>{pct(g.share)}</em>
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>

          <Card title={a.subLabel + ' by location'} note={'Darker means more units.' + (a.heat.hidden ? ' Ten largest shown; ' + a.heat.hidden + ' more are in the list above.' : '')}>
            <HeatMap heat={a.heat} label={a.subLabel} />
          </Card>

          <div className="bi-pair">
            <Card
              title="How fast it is selling"
              note={a.movement ? 'Units now in stock, by days of cover of each product.' + (f.location?.length ? ' Sales of the selected location only.' : '') : null}
            >
              {a.movement ? (
                <>
                  <div className="sa-strip thick">
                    {COVER_BANDS.map(([key, label]) => (
                      <div key={key} style={{ '--w': a.movement.units > 0 ? (a.movement.bands[key].units * 100) / a.movement.units + '%' : '0%', '--c': BAND_COLORS[key] }} title={label}>
                        <span />
                      </div>
                    ))}
                  </div>
                  <dl className="sa-keys list">
                    {COVER_BANDS.map(([key, label]) => (
                      <div key={key} style={{ '--c': BAND_COLORS[key] }}>
                        <dt>{label}</dt>
                        <dd>
                          {num(a.movement.bands[key].units)}
                          <em>{a.movement.units > 0 ? pct((a.movement.bands[key].units * 100) / a.movement.units) : ''} · {num(a.movement.bands[key].styles)} products</em>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="bi-note">
                    Sell-through {a.movement.sellThrough === null ? 'N/A' : pct(a.movement.sellThrough)} (sold ÷ sold plus stock).
                    {a.movement.uncoded > 0 ? ' ' + num(a.movement.uncoded) + ' units without a product code are not counted here.' : ''}
                  </p>
                </>
              ) : (
                <p className="bi-note">Map product codes in both the Inventory and Sales uploads to see this.</p>
              )}
            </Card>
            <Card
              title="Stock ageing"
              note={a.ageing ? 'From the Stock with Launch Date upload as at ' + dateLabel(a.ageing.date) + ', for the same categories: ' + num(a.ageing.total) + ' units.' : null}
            >
              {a.ageing ? (
                <Bars list={a.ageing.bands.map((b) => ({ name: b.name, units: b.units, share: b.share }))} color="--s3" />
              ) : (
                <p className="bi-note">
                  {focus.sub || focus.supplier
                    ? 'The ageing file has no sub category or supplier, so it is hidden while one is selected.'
                    : 'No ageing figures match this stock.'}
                </p>
              )}
            </Card>
          </div>

          {!!a.movement?.bySub.length && (
            <Card title={'Units with no sales, by ' + a.subLabel.toLowerCase()} note="The percentage is the part of that group's coded stock with no sales in 90 days.">
              <Bars list={a.movement.bySub.slice(0, 8).map((g) => ({ name: g.name, units: g.idle, share: g.share }))} color="--s5" />
            </Card>
          )}

          <Card title="Top 10 products by stock">
            <Styles list={a.styles} total={a.shareBase} label={a.subLabel} />
          </Card>

          <Card title="Negative stock" note="Balances below zero usually mean a count, transfer or billing entry to check.">
            {a.negative.lines.length ? (
              <div className="sa-split">
                <Bars list={a.negative.locations.map((g) => ({ name: g.name, units: g.neg }))} color="--s5" />
                <div className="sa-scroll">
                  <table className="sa-table">
                    <thead>
                      <tr>
                        <th scope="col">Product</th>
                        <th scope="col">Location</th>
                        <th scope="col" className="r">Units below zero</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.negative.lines.slice(0, 8).map((r, i) => (
                        <tr key={i}>
                          <th scope="row">
                            <span>
                              {r.name || r.sku || r.sub}
                              {r.sku && r.sku !== r.name && <small>{r.sku}</small>}
                            </span>
                          </th>
                          <td>{r.location}</td>
                          <td className="r bad">{num(r.neg)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {a.negative.lines.length > 8 && (
                    <p className="bi-note">Eight largest of {num(a.negative.lines.length)}. The Excel download has all of them.</p>
                  )}
                </div>
              </div>
            ) : (
              <p className="bi-note">No negative balances in this selection.</p>
            )}
          </Card>

          <p className="bi-note sa-foot">
            Check: {num(k.positive)} positive − {num(-k.negative)} negative = {num(k.net)} net units.
            {!scope && a.rowCounts
              ? ' Stock file rows used: ' + num(a.rowCounts.positive) + ' with stock, ' + num(a.rowCounts.negative) + ' below zero, ' + num(a.rowCounts.zero) + ' at zero.'
              : ''}{' '}
            Quantities only; this is a snapshot, not a physical count.
          </p>
        </>
      )}
    </div>
  );
}
