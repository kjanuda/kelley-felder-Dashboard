'use client';
import Link from 'next/link';
import { Count } from './Motion';
import {
  Banknote, Boxes, Calculator, CalendarDays, CalendarRange, Clock3, PackageCheck, PackageOpen,
  ShoppingBag, TrendingUp, Truck, Undo2,
} from 'lucide-react';

const ICONS = {
  sales: Banknote, units: ShoppingBag, stock: Boxes, grn: PackageCheck, growth: TrendingUp,
  cover: Clock3, aged: CalendarDays, unlaunched: PackageOpen, avgSales: CalendarRange, avgGrn: Truck,
  avgUnits: Calculator, returns: Undo2,
};
const short = (v) =>
  Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
export function formatKpi(card) {
  const v = card.value;
  if (v === null || v === undefined) return 'N/A';
  if (card.format === 'money') return 'LKR ' + short(v);
  if (card.format === 'average') return v.toLocaleString('en-US', {maximumFractionDigits: 2});
  if (card.format === 'percent') return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  return Math.round(v).toLocaleString('en-US') + (card.id === 'cover' ? ' days' : '');
}

function Spark({ values = [] }) {
  const known = values.filter(Number.isFinite);
  if (known.length < 2) return <span className="spark-none" />;
  const min = Math.min(...known),
    range = Math.max(...known) - min || 1;
  // Gaps stay gaps: a missing month is not drawn as zero.
  const segments = [[]];
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) return segments.push([]);
    segments.at(-1).push(
      ((i * 96) / Math.max(1, values.length - 1) + 2).toFixed(1) +
        ',' +
        (24 - ((v - min) / range) * 20).toFixed(1),
    );
  });
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      {segments.map((s, i) =>
        s.length > 1 ? (
          <polyline key={i} points={s.join(' ')} />
        ) : s.length ? (
          <circle key={i} cx={s[0].split(',')[0]} cy={s[0].split(',')[1]} r="1.6" />
        ) : null,
      )}
    </svg>
  );
}

function Change({ compare, better }) {
  if (!compare) return null;
  if (compare.pct === null || compare.pct === undefined)
    return <span className="delta none">{compare.label}</span>;
  const up = compare.pct > 0.05,
    down = compare.pct < -0.05;
  const good = better === 'up' ? up : better === 'down' ? down : false,
    bad = better === 'up' ? down : better === 'down' ? up : false;
  return (
    <span className={'delta ' + (good ? 'good' : bad ? 'bad' : '')}>
      <b>
        {up ? '▲' : down ? '▼' : '■'} {Math.abs(compare.pct).toFixed(1)}%
      </b>{' '}
      {compare.label}
    </span>
  );
}

export default function Kpis({ cards, links = {}, variant }) {
  return (
    <div className="kpis">
      {cards.map((card) => {
        const Icon = ICONS[card.id] || Boxes;
        const body = variant === 'compact' ? (
          <>
            <span className="kpi-label"><Icon size={15} aria-hidden="true" /> {card.label}</span>
            <strong><Count value={card.value} format={(value) => formatKpi({ ...card, value })} /></strong>
            {card.note && <span className="kpi-note">{card.note}</span>}
          </>
        ) : variant === 'tile' ? (
          <>
            <span className="tile-icon">
              <Icon size={20} aria-hidden="true" />
            </span>
            <span className="kpi-label">{card.label}</span>
            <strong>
              <Count value={card.value} format={(value) => formatKpi({ ...card, value })} />
            </strong>
            {card.format === 'money' && card.value !== null && (
              <span className="kpi-exact">
                LKR {card.value.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </span>
            )}
            <span className="kpi-note">{card.note}</span>
            <Spark values={card.spark} />
            {(card.compare || card.id === 'growth') && (
              <span className="tile-foot">
                <Change compare={card.compare} better={card.better} />
                {!card.compare && <span className="delta">Month-on-month change</span>}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="kpi-label">
              <Icon size={16} aria-hidden="true" /> {card.label}
            </span>
            <strong>
              <Count value={card.value} format={(value) => formatKpi({ ...card, value })} />
            </strong>
            {card.format === 'money' && card.value !== null && (
              <span className="kpi-exact">
                LKR {card.value.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </span>
            )}
            <span className="kpi-note">{card.note}</span>
            <Change compare={card.compare} better={card.better} />
            <Spark values={card.spark} />
          </>
        );
        return links[card.id] ? (
          <Link key={card.id} href={links[card.id]} className={variant === 'tile' ? 'kpi tile' : 'kpi'}>
            {body}
          </Link>
        ) : (
          <div key={card.id} className={variant === 'tile' ? 'kpi tile' : 'kpi'}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
