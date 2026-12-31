'use client';
import { useRef, useEffect } from 'react';
import { stillMotion } from './Motion';
import * as echarts from 'echarts/core';
import { LineChart, BarChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
echarts.use([
  GridComponent,
  LegendComponent,
  TooltipComponent,
  LineChart,
  BarChart,
  PieChart,
  CanvasRenderer,
]);
export const compact = (v) =>
  Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
const format = (kind) => (v) => {
  if (v == null || v === '-') return 'No data';
  const n = Number(v).toLocaleString('en-US', { maximumFractionDigits: kind === 'money' ? 2 : 0 });
  if (kind === 'percent') return Number(v).toFixed(1) + '%';
  return kind === 'money' ? 'LKR ' + n : kind === 'days' ? n + ' days' : n + ' units';
};
const SLICE_LIMIT = 7;
// kind: line | column | rank | hstack | pie | combo | delta | forecast
export default function InsightChart({
  kind,
  rows,
  names,
  select,
  label,
  unit = 'units',
  colors = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'],
  selected,
  chartRef,
  height,
  shortMonths,
}) {
  const ref = useRef(null),
    click = useRef(select);
  click.current = select;
  const horizontal = kind === 'rank' || kind === 'hstack' || kind === 'delta',
    pie = kind === 'pie',
    stacked = kind === 'hstack';
  const empty = !rows.some((r) => r.slice(1).some((v) => v !== null && v !== 0));
  const signature = JSON.stringify([kind, rows, names, selected, unit, colors]);
  useEffect(() => {
    if (empty) return;
    const chart = echarts.init(ref.current);
    if (chartRef) chartRef.current = chart;
    // Read from the chart itself so a page can set its own colours.
    const css = getComputedStyle(ref.current),
      token = (name) => css.getPropertyValue(name).trim();
    const palette = colors.map(token),
      text = token('--chart-text'),
      grid = token('--chart-grid'),
      surface = token('--chart-surface');
    const narrow = ref.current.clientWidth < 420;
    const labels = rows.map((r) => r[0]);
    const dim = (name) => (selected?.length && !selected.includes(name) ? 0.35 : 1);
    // With only a few columns every label must show, so wrap instead of skipping.
    const few = !horizontal && kind === 'column' && rows.length <= 9;
    const axis = {
      type: 'category',
      data: labels,
      axisLabel: {
        color: text,
        fontSize: few && narrow ? 9 : 11,
        hideOverlap: !few,
        // "Dec ’25" reads as "Dec" on narrow cards; the tooltip keeps the year.
        ...(shortMonths ? { formatter: (v) => String(v).split(' ')[0] } : {}),
        ...(horizontal ? { width: narrow ? 90 : 140, overflow: 'truncate', interval: 0 } : {}),
        ...(few
          ? {
              interval: 0,
              width: Math.max(30, Math.floor((ref.current.clientWidth - 50) / rows.length) - 4),
              overflow: 'break',
            }
          : {}),
      },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: grid } },
    };
    const value = {
      type: 'value',
      splitNumber: 4,
      axisLabel: {
        color: text,
        formatter: unit === 'percent' ? (v) => v + '%' : compact,
        fontSize: 11,
      },
      splitLine: { lineStyle: { color: grid } },
    };
    const option = {
      animation: !stillMotion(),
      animationDuration: kind === 'line' || kind === 'combo' ? 1400 : 1000,
      animationEasing: 'cubicOut',
      color: palette,
      textStyle: { fontFamily: 'system-ui' },
      // richText rendering: names from Excel are drawn as text, never as HTML.
      tooltip: {
        trigger: pie ? 'item' : 'axis',
        renderMode: 'richText',
        confine: true,
        valueFormatter: format(unit),
        backgroundColor: surface,
        borderColor: grid,
        textStyle: { color: token('--chart-strong'), fontSize: 12 },
        axisPointer: { type: kind === 'line' || kind === 'combo' ? 'line' : 'shadow' },
      },
      legend: {
        show: pie || names.length > 1,
        type: stacked || pie ? 'plain' : 'scroll',
        bottom: 0,
        itemWidth: 10,
        itemHeight: 10,
        icon: 'circle',
        textStyle: { color: text, fontSize: 11 },
        pageTextStyle: { color: text },
      },
    };
    if (pie) {
      const positive = rows.filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
      const shown = positive.slice(0, SLICE_LIMIT),
        rest = positive.slice(SLICE_LIMIT).reduce((n, r) => n + r[1], 0);
      option.series = [
        {
          type: 'pie',
          radius: ['44%', '62%'],
          center: ['50%', '42%'],
          labelLine: { length: 7, length2: 6 },
          emphasis: { scale: true, scaleSize: 6 },
          itemStyle: { borderColor: surface, borderWidth: 2 },
          label: { formatter: (p) => p.percent.toFixed(1) + '%', fontSize: 11, color: text, overflow: 'none' },
          data: [...shown, ...(rest ? [['All others', rest]] : [])].map(([name, v]) => ({
            name,
            value: v,
            itemStyle: { opacity: dim(name) },
          })),
        },
      ];
    } else {
      option.grid = {
        left: 4,
        right: kind === 'rank' ? 56 : 14,
        top: 14,
        bottom: stacked ? (narrow ? 76 : 50) : names.length > 1 ? 30 : 6,
        containLabel: true,
      };
      option.xAxis = horizontal ? value : axis;
      option.yAxis = horizontal ? { ...axis, inverse: true } : value;
      option.series = names.map((name, i) => {
        const line = kind === 'line' || (kind === 'combo' && i === 1);
        return {
          name,
          type: line ? 'line' : 'bar',
          stack: stacked ? 'total' : undefined,
          barMaxWidth: horizontal ? 16 : 26,
          barGap: '10%',
          symbol: 'circle',
          symbolSize: 8,
          // Columns and bars rise one after another.
          animationDelay: line ? 0 : (index) => index * 45 + i * 60,
          emphasis: line
            ? { scale: 1.6 }
            : { itemStyle: { shadowBlur: 10, shadowColor: 'rgba(16, 24, 40, 0.25)' } },
          connectNulls: false,
          z: line ? 3 : 2,
          lineStyle: { width: 2 },
          itemStyle: stacked
            ? { borderColor: surface, borderWidth: 1 }
            : line
              ? {}
              : { borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0] },
          label: {
            show: kind === 'rank' && names.length === 1,
            position: 'right',
            formatter: (p) => compact(p.value),
            color: text,
            fontSize: 11,
          },
          data: rows.map((r) => ({ value: r[i + 1], itemStyle: { opacity: dim(r[0]) } })),
        };
      });
    }
    if (kind === 'delta') {
      // Rises to the right in green, falls to the left in red.
      const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + compact(Math.abs(v));
      option.legend.show = false;
      option.grid = { left: 4, right: 12, top: 4, bottom: 6, containLabel: true };
      option.tooltip.valueFormatter = (v) => (v > 0 ? '+' : '') + format(unit)(v);
      option.yAxis = { ...option.yAxis, axisLine: { onZero: false, show: false } };
      // Falls are labelled just right of zero, so a label never runs into a name.
      const high = Math.max(0, ...rows.map((r) => r[1])),
        low = Math.max(0, ...rows.map((r) => -r[1]));
      const nice = (v) => {
        const step = v > 0 ? 10 ** Math.floor(Math.log10(v)) / 2 : 1;
        return Math.ceil(v / step) * step;
      };
      option.xAxis = {
        ...value,
        axisLabel: { ...value.axisLabel, formatter: signed, hideOverlap: true, showMinLabel: false, showMaxLabel: false },
        min: -nice(low * 1.05),
        max: nice(Math.max(high * 1.3, low * 0.4)),
      };
      option.series = [
        {
          name: names[0],
          type: 'bar',
          barMaxWidth: 22,
          animationDelay: (index) => index * 60,
          data: rows.map((r) => ({
            value: r[1],
            itemStyle: {
              color: token(r[1] < 0 ? '--s5' : '--s1'),
              borderRadius: r[1] < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0],
              opacity: dim(r[0]),
            },
            label: {
              show: true,
              position: 'right',
              formatter: () => signed(r[1]),
              color: text,
              fontSize: 11,
            },
          })),
        },
      ];
    }
    if (kind === 'forecast') {
      // Columns of rows: month, actual, forecast, low, high.
      const [actual, predicted] = [token('--s1'), token('--s2')];
      const band = (name, data, color) => ({
        name,
        type: 'line',
        stack: 'range',
        symbol: 'none',
        silent: true,
        lineStyle: { opacity: 0 },
        areaStyle: color ? { color, opacity: 0.14 } : { opacity: 0 },
        data,
      });
      const line = (name, data, color, dashed) => ({
        name,
        type: 'line',
        symbol: 'circle',
        symbolSize: 8,
        z: 3,
        itemStyle: { color },
        lineStyle: { width: 2.5, color, type: dashed ? 'dashed' : 'solid' },
        data,
      });
      option.color = [actual, predicted, predicted];
      option.legend = { ...option.legend, show: true, data: [names[0], names[1], 'Likely range'] };
      option.grid = { left: 4, right: 14, top: 14, bottom: 30, containLabel: true };
      option.tooltip.formatter = (points) => {
        const r = rows[points[0].dataIndex];
        const lines = [r[0]];
        if (r[1] !== null) lines.push(names[0] + ': ' + format(unit)(r[1]));
        else
          lines.push(
            names[1] + ': ' + format(unit)(r[2]),
            'Range: ' + format(unit)(r[3]) + ' to ' + format(unit)(r[4]),
          );
        return lines.join('\n');
      };
      option.series = [
        band('low', rows.map((r) => r[3])),
        band('Likely range', rows.map((r) => (r[3] === null ? null : r[4] - r[3])), predicted),
        line(names[0], rows.map((r) => r[1]), actual),
        line(names[1], rows.map((r) => r[2]), predicted, true),
      ];
    }
    chart.setOption(option);
    chart.on('click', (e) => {
      if (e.name !== 'All others') click.current?.(e.name, e.seriesName, e.dataIndex);
    });
    // Draw again when the card scrolls into view, so the animation is seen.
    const box = ref.current.closest('.bi-box, .panel');
    let timer;
    const replay = (e) => {
      timer = setTimeout(() => {
        chart.clear();
        chart.setOption(option);
      }, e.detail);
    };
    if (box && !['in', 'done'].includes(box.dataset.reveal))
      box.addEventListener('kf:reveal', replay, { once: true });
    // Resizing cancels a running animation, so only resize when the size really changes.
    let size = ref.current.clientWidth + 'x' + ref.current.clientHeight;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.target.clientWidth + 'x' + entry.target.clientHeight;
      if (next === size) return;
      size = next;
      chart.resize();
    });
    observer.observe(ref.current);
    return () => {
      clearTimeout(timer);
      box?.removeEventListener('kf:reveal', replay);
      observer.disconnect();
      chart.dispose();
      if (chartRef) chartRef.current = null;
    };
  }, [signature, empty]);
  return empty ? (
    <div className="bi-empty">No data for this selection</div>
  ) : (
    <div
      ref={ref}
      className={'bi-chart' + (select ? ' clickable' : '')}
      style={height ? { height } : undefined}
      role="img"
      aria-label={label + '. Use the data table button for values.'}
    />
  );
}
