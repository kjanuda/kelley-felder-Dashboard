// Draws the Stock analysis as A4 landscape pages and saves them as one PDF, in the browser.
import { imagePagesPdf } from './report-export.mjs';
import { topWithRest, COVER_BANDS } from './stock-analysis.mjs';
import { dateLabel } from './report-model.mjs';

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const W = 1120,
  H = 775,
  M = 34;
const INK = '#1f2328',
  MUTED = '#6b7280',
  LINE = '#e5e7eb',
  SOFT = '#f6f7f9';
const SLICES = ['#43a047', '#2a72cc', '#f2a600', '#6a4ce2'],
  REST = '#b6bcc6';
const BANDS = { d30: '#1b6e34', d90: '#43a047', d180: '#a5d6a7', over: '#f2a600', none: '#d64545' };
const TONES = { info: '#2a72cc', warning: '#f2a600', serious: '#f47230', critical: '#d64545' };
const num = (n) =>
  n === null || n === undefined
    ? 'N/A'
    : (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('en-US');
const pct = (n) => (n > 0 && n < 0.05 ? '<0.1' : n.toFixed(1)) + '%';
const label = (name) => (name === '50% Off' ? 'Discounted' : name === 'Normal' ? 'Normal' : name);

function text(ctx, value, x, y, { size = 13, bold = false, color = INK, align = 'left', width } = {}) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px Arial';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  let t = String(value);
  if (width && ctx.measureText(t).width > width) {
    while (t.length > 1 && ctx.measureText(t + '…').width > width) t = t.slice(0, -1);
    t += '…';
  }
  ctx.fillText(t, x, y);
}
function paragraph(ctx, value, x, y, width, { size = 13, color = INK, leading = 17 } = {}) {
  ctx.font = size + 'px Arial';
  let line = '';
  for (const word of value.split(' ')) {
    if (line && ctx.measureText(line + ' ' + word).width > width) {
      text(ctx, line, x, y, { size, color });
      y += leading;
      line = word;
    } else line += (line ? ' ' : '') + word;
  }
  if (line) text(ctx, line, x, y, { size, color });
  return y + leading;
}
function box(ctx, x, y, w, h, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, 8) : ctx.rect(x, y, w, h);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
const heading = (ctx, value, x, y) => text(ctx, value, x, y, { size: 16, bold: true });

// name | bar | units | share
function bars(ctx, list, x, y, w, { rowH = 22, color = '#43a047', nameW = 170, share = true } = {}) {
  const max = Math.max(1, ...list.map((g) => Math.abs(g.units)));
  const valueW = share ? 118 : 62,
    track = w - nameW - valueW - 8;
  list.forEach((g, i) => {
    const top = y + i * rowH,
      mid = top + rowH / 2 + 4;
    text(ctx, label(g.name), x, mid, { size: 12, width: nameW - 8 });
    box(ctx, x + nameW, top + 6, track, rowH - 12, SOFT);
    const length = (Math.abs(g.units) * track) / max;
    if (length > 0) box(ctx, x + nameW, top + 6, Math.max(length, 2), rowH - 12, g.rest ? REST : color);
    text(ctx, num(g.units), x + nameW + track + 62, mid, { size: 12, bold: true, align: 'right' });
    if (share && g.share !== undefined)
      text(ctx, pct(g.share), x + w, mid, { size: 12, color: MUTED, align: 'right' });
  });
  return y + list.length * rowH;
}

// columns: [label, width, align]
function table(ctx, columns, rows, x, y, { rowH = 22, size = 12 } = {}) {
  const width = columns.reduce((n, c) => n + c[1], 0);
  box(ctx, x, y, width, rowH + 2, '#1f2328');
  let left = x;
  for (const [title, w, align] of columns) {
    text(ctx, title, align === 'right' ? left + w - 8 : left + 8, y + rowH / 2 + 5, { size: 11, bold: true, color: '#fff', align: align || 'left', width: w - 12 });
    left += w;
  }
  rows.forEach((row, i) => {
    const top = y + rowH + 2 + i * rowH;
    if (i % 2) box(ctx, x, top, width, rowH, SOFT);
    let at = x;
    row.forEach((value, j) => {
      const [, w, align] = columns[j];
      text(ctx, value, align === 'right' ? at + w - 8 : at + 8, top + rowH / 2 + 4, { size, align: align || 'left', width: w - 12, color: String(value).startsWith('−') ? '#c62828' : INK });
      at += w;
    });
  });
  return y + rowH + 2 + rows.length * rowH;
}

function newPage() {
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  return { canvas, ctx };
}

function frame(ctx, a, title, scope, page, pages) {
  box(ctx, M, 22, W - 2 * M, 52, '#1f2328');
  text(ctx, title, M + 18, 55, { size: 21, bold: true, color: '#fff' });
  text(ctx, 'Stock as at ' + dateLabel(a.date), W - M - 18, 46, { size: 13, bold: true, color: '#fff', align: 'right' });
  text(ctx, scope || 'All stock', W - M - 18, 64, { size: 11, color: '#d1d5db', align: 'right', width: 520 });
  ctx.strokeStyle = LINE;
  ctx.beginPath();
  ctx.moveTo(M, H - 34);
  ctx.lineTo(W - M, H - 34);
  ctx.stroke();
  text(ctx, 'KF Insight · Kelly Felder · Internal · Quantities in units', M, H - 16, { size: 10, color: MUTED });
  text(ctx, page + ' / ' + pages, W - M, H - 16, { size: 10, color: MUTED, align: 'right' });
}

function summaryPage(ctx, a) {
  const k = a.kpis;
  const tiles = [
    ['Net stock', k.net, 'positive less negative'],
    ['Positive balances', k.positive, num(k.products) + ' products'],
    ['Negative balances', k.negative, num(k.negativeRows) + (a.detailed ? ' rows' : ' balances')],
    ['Days of cover', a.movement?.cover ?? null, a.movement ? 'products in stock' : 'not available'],
  ];
  const tileW = (W - 2 * M - 36) / 4;
  tiles.forEach(([name, value, note], i) => {
    const x = M + i * (tileW + 12);
    box(ctx, x, 88, tileW, 82, '#fff', LINE);
    text(ctx, name, x + 14, 108, { size: 12, color: MUTED });
    text(ctx, num(value), x + 14, 142, { size: 30, bold: true, color: value < 0 ? '#c62828' : INK });
    text(ctx, note, x + 14, 160, { size: 11, color: MUTED });
  });

  heading(ctx, 'Stock by ' + a.subLabel.toLowerCase(), M, 204);
  const slices = topWithRest(a.subs, 4);
  const cx = M + 88,
    cy = 308;
  let angle = -Math.PI / 2;
  slices.forEach((g, i) => {
    const sweep = (g.share / 100) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 66, angle, angle + sweep);
    ctx.strokeStyle = g.rest ? REST : SLICES[i];
    ctx.lineWidth = 28;
    ctx.stroke();
    angle += sweep;
  });
  text(ctx, num(k.net), cx, cy + 4, { size: 18, bold: true, align: 'center' });
  text(ctx, 'net units', cx, cy + 20, { size: 10, color: MUTED, align: 'center' });
  slices.forEach((g, i) => {
    const y = 412 + i * 20;
    box(ctx, M + 4, y - 10, 11, 11, g.rest ? REST : SLICES[i]);
    text(ctx, g.name, M + 22, y, { size: 12, width: 130 });
    text(ctx, pct(g.share), M + 196, y, { size: 12, bold: true, align: 'right' });
  });

  const list = a.subs.slice(0, 14);
  const end = bars(ctx, list, M + 232, 216, 408, { nameW: 150, rowH: 21 });
  if (a.subs.length > list.length)
    text(ctx, '+ ' + (a.subs.length - list.length) + ' more on the dashboard', M + 232, end + 14, { size: 11, color: MUTED });

  const x = M + 668,
    w = W - M - x;
  heading(ctx, 'Key findings', x, 204);
  let y = 216;
  for (const item of a.findings) {
    if (y > 660) break;
    box(ctx, x, y + 2, 4, 46, TONES[item.tone]);
    text(ctx, item.title, x + 14, y + 15, { size: 13, bold: true });
    y = paragraph(ctx, item.text, x + 14, y + 32, w - 18, { size: 12, color: '#374151', leading: 15 }) + 12;
  }
}

function spreadPage(ctx, a) {
  heading(ctx, 'Locations', M, 104);
  const places = a.locations.filter((g) => g.units !== 0);
  bars(ctx, places.slice(0, 26), M, 114, 500, { nameW: 170, rowH: 22, color: '#2a72cc' });
  if (places.length > 26)
    text(ctx, '+ ' + (places.length - 26) + ' more locations on the dashboard', M, 114 + 26 * 22 + 16, { size: 11, color: MUTED });
  const x = M + 540,
    w = W - M - x;
  heading(ctx, 'Normal and discounted', x, 104);
  let y = bars(ctx, a.price, x, 114, w, { color: '#43a047' });
  heading(ctx, 'Department mix', x, y + 30);
  const departments = a.departments.filter((g) => g.units !== 0);
  y = bars(ctx, departments.slice(0, 9), x, y + 40, w, { color: '#6a4ce2', nameW: 210 });
  if (departments.length > 9) {
    text(ctx, '+ ' + (departments.length - 9) + ' more departments on the dashboard', x, y + 12, { size: 10, color: MUTED });
    y += 14;
  }
  heading(ctx, a.hasSupplier ? 'Suppliers (ten largest)' : 'Suppliers', x, y + 30);
  if (a.hasSupplier) bars(ctx, topWithRest(a.suppliers, 10), x, y + 40, w, { color: '#00a8c6', nameW: 210, rowH: 20 });
  else text(ctx, 'Supplier is not in this upload.', x, y + 52, { size: 12, color: MUTED });
}

function movementPage(ctx, a) {
  heading(ctx, a.subLabel + ' by location', M, 104);
  const heat = a.heat,
    first = 180,
    cell = (W - 2 * M - first - 80) / heat.columns.length;
  heat.columns.forEach((c, j) =>
    text(ctx, c === 'OTHER' ? 'Other' : c, M + first + j * cell + cell / 2, 128, { size: 10, bold: true, color: MUTED, align: 'center', width: cell - 4 }),
  );
  text(ctx, 'Total', W - M - 6, 128, { size: 10, bold: true, color: MUTED, align: 'right' });
  heat.rows.forEach((row, i) => {
    const y = 136 + i * 24;
    text(ctx, row.name, M, y + 16, { size: 12, width: first - 10 });
    row.values.forEach((v, j) => {
      const strength = v > 0 ? 0.08 + 0.84 * Math.sqrt(v / heat.max) : 0;
      const x = M + first + j * cell;
      box(ctx, x + 1, y + 1, cell - 2, 22, strength ? 'rgba(33, 122, 58, ' + strength.toFixed(3) + ')' : SOFT);
      text(ctx, v === 0 ? '·' : num(v), x + cell / 2, y + 16, { size: 11, align: 'center', color: v < 0 ? '#c62828' : strength > 0.55 ? '#fff' : INK });
    });
    text(ctx, num(row.total), W - M - 6, y + 16, { size: 12, bold: true, align: 'right' });
  });

  const top = 136 + Math.max(heat.rows.length, 1) * 24 + 36;
  heading(ctx, 'How fast it is selling', M, top);
  if (a.movement) {
    let y = top + 14;
    for (const [key, name] of COVER_BANDS) {
      const band = a.movement.bands[key],
        share = a.movement.units > 0 ? (band.units * 100) / a.movement.units : 0;
      box(ctx, M, y + 5, 12, 12, BANDS[key]);
      text(ctx, name, M + 20, y + 16, { size: 12 });
      box(ctx, M + 170, y + 5, 180, 12, SOFT);
      if (share > 0) box(ctx, M + 170, y + 5, Math.max((share * 180) / 100, 2), 12, BANDS[key]);
      text(ctx, num(band.units), M + 415, y + 16, { size: 12, bold: true, align: 'right' });
      text(ctx, pct(share), M + 470, y + 16, { size: 12, color: MUTED, align: 'right' });
      y += 24;
    }
    text(ctx, 'Sales for 90 days to ' + dateLabel(a.salesEnd) + ', matched by product code.', M, y + 16, { size: 10, color: MUTED });
  } else text(ctx, 'Needs product codes and a sales upload.', M, top + 28, { size: 12, color: MUTED });
  const x = M + 540;
  heading(ctx, 'Stock ageing', x, top);
  if (a.ageing) {
    const y = bars(ctx, a.ageing.bands, x, top + 14, W - M - x, { color: '#f2a600', nameW: 150, rowH: 21 });
    text(ctx, 'Ageing file as at ' + dateLabel(a.ageing.date) + ' · ' + num(a.ageing.total) + ' units', x, y + 14, { size: 10, color: MUTED });
  } else text(ctx, 'No ageing figures for this selection.', x, top + 28, { size: 12, color: MUTED });
}

function actionPage(ctx, a) {
  const sales = a.styles.some((s) => s.sold !== null);
  heading(ctx, 'Top 10 products by stock', M, 104);
  let y = table(
    ctx,
    [['Product', sales ? 430 : 610], [a.subLabel, 180], ['Stock', 90, 'right'], ['Share', 80, 'right'], ['Locations', 92, 'right'], ...(sales ? [['Sold 90 days', 90, 'right'], ['Days of cover', 90, 'right']] : [])],
    a.styles.map((s) => [
      s.name,
      s.sub,
      num(s.units),
      a.shareBase > 0 ? pct((s.units * 100) / a.shareBase) : 'N/A',
      num(s.locations),
      ...(sales ? [num(s.sold), s.cover === null ? 'No sales' : num(s.cover)] : []),
    ]),
    M,
    114,
  );
  heading(ctx, 'Negative stock by location', M, y + 34);
  if (!a.negative.lines.length) {
    text(ctx, 'No negative balances in this selection.', M, y + 56, { size: 12, color: MUTED });
    return;
  }
  const bottom = y + 44;
  bars(ctx, a.negative.locations.slice(0, 12).map((g) => ({ name: g.name, units: g.neg })), M, bottom, 420, { color: '#d64545', share: false, rowH: 21 });
  table(
    ctx,
    [['Product (largest negative balances)', 320], ['Location', 180], ['Units', 92, 'right']],
    a.negative.lines.slice(0, 12).map((r) => [r.name || r.sku || r.sub, r.location, num(r.neg)]),
    W - M - 592,
    bottom,
    { rowH: 20, size: 11 },
  );
  text(ctx, 'Check: ' + num(a.kpis.positive) + ' positive − ' + num(-a.kpis.negative) + ' negative = ' + num(a.kpis.net) + ' net units. Snapshot, not a physical count.', M, H - 44, { size: 11, color: MUTED });
}

export function renderStockPages(a, { scope = '' } = {}) {
  const pages = [
    ['Stock analysis report', summaryPage],
    ['Where the stock is', spreadPage],
    ['Movement and ageing', movementPage],
    ['Products and checks', actionPage],
  ];
  return pages.map(([title, draw], i) => {
    const { canvas, ctx } = newPage();
    frame(ctx, a, title, scope, i + 1, pages.length);
    draw(ctx, a);
    return canvas;
  });
}

export async function downloadStockPdf(a, options) {
  const images = [];
  for (const canvas of renderStockPages(a, options)) {
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Unable to create the PDF.'))), 'image/jpeg', 0.95),
    );
    images.push({ width: canvas.width, height: canvas.height, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  saveBlob(imagePagesPdf(images), 'Stock analysis ' + a.date + '.pdf');
}
