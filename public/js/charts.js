import { esc, money, num } from './ui.js';

export const COLORS = { RECEIPT: '#2f7d55', SHIPMENT: '#3a5a8c', WRITE_OFF: '#c2562b' };

const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
};

/**
 * Згрупована стовпчикова діаграма (SVG) для динаміки руху.
 * @param {string[]} labels
 * @param {{name:string,color:string,values:number[]}[]} series
 */
export function barChart(labels, series, { height = 260, format = num } = {}) {
  const W = 900, H = height, L = 64, R = 10, T = 12, B = 42;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const pw = (W - L - R) / Math.max(labels.length, 1);
  const bw = Math.max(2, Math.min(18, (pw * 0.8) / series.length));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const every = Math.ceil(labels.length / 12);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const t of ticks) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#ecebe6"/>`;
    svg += `<text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${esc(format(t))}</text>`;
  }
  labels.forEach((lab, i) => {
    const x0 = L + i * pw + (pw - bw * series.length) / 2;
    series.forEach((s, k) => {
      const v = s.values[i] ?? 0;
      if (v > 0) {
        svg += `<rect x="${x0 + k * bw}" y="${y(v)}" width="${bw - 1}" height="${y(0) - y(v)}" rx="1.5" fill="${s.color}"><title>${esc(lab)} — ${esc(s.name)}: ${esc(format(v))}</title></rect>`;
      }
    });
    if (i % every === 0) {
      svg += `<text x="${L + i * pw + pw / 2}" y="${H - B + 16}" text-anchor="middle">${esc(lab)}</text>`;
    }
  });
  svg += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#cfccc4"/></svg>`;
  const legend = series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');
  return `<div class="chart">${svg}</div><div class="legend">${legend}</div>`;
}

/** Горизонтальні смуги (частка від максимуму) — для структури вартості залишків. */
export function hbars(items, { format = money, color = '#3a5a8c' } = {}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return items.map((i) => `<div class="hbar"><span title="${esc(i.name)}">${esc(i.name)}</span>
    <div class="track"><div class="bar" style="width:${(i.value / max) * 100}%;background:${color}"></div></div>
    <span class="num" style="text-align:right">${esc(format(i.value))}</span></div>`).join('');
}

/** Лінійний графік залишку (для картки товару). */
export function lineChart(points, { height = 200, color = '#3a5a8c' } = {}) {
  if (points.length < 2) return '<div class="empty">Недостатньо даних для графіка</div>';
  const W = 900, H = height, L = 50, R = 10, T = 10, B = 30;
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const x = (i) => L + ((W - L - R) * i) / (points.length - 1);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  let svg = `<svg viewBox="0 0 ${W} ${H}">`;
  for (const f of [0, 0.5, 1]) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#ecebe6"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${num(max * f)}</text>`;
  }
  svg += `<path d="${path} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z" fill="${color}" opacity=".08"/>`;
  svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;
  const every = Math.ceil(points.length / 8);
  points.forEach((p, i) => {
    if (i % every === 0) svg += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  return `<div class="chart">${svg}</svg></div>`;
}
