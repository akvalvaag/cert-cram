// Minimal SVG line chart for "accuracy over time", with a hover crosshair + tooltip.
// Colors come from CSS custom properties (--series-1, --grid, --text-2, --surface) so light/dark swap in CSS.

const NS = 'http://www.w3.org/2000/svg';
const DAY = 24 * 60 * 60 * 1000;

function el(name, attrs = {}) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

export function fmtDate(key, opts = { day: 'numeric', month: 'short' }) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

const pct = (p) => Math.round((p.right / p.total) * 100);

/**
 * Render points [{ date: 'YYYY-MM-DD', right, total }] into `host` (an empty, positioned element).
 * options.compact gives a shorter chart for small multiples.
 */
export function renderLineChart(host, points, { compact = false, title = 'First-try accuracy' } = {}) {
  host.replaceChildren();
  const width = Math.max(220, host.clientWidth || 300);
  const height = compact ? 120 : 220;
  const m = { top: 12, right: 44, bottom: 24, left: 40 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;

  const times = points.map((p) => { const [y, mo, d] = p.date.split('-').map(Number); return new Date(y, mo - 1, d).getTime(); });
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const span = Math.max(t1 - t0, DAY);
  const x = (t) => (points.length === 1 ? m.left + iw / 2 : m.left + ((t - t0) / span) * iw);
  const y = (v) => m.top + ih - (v / 100) * ih;

  const svg = el('svg', {
    width, height, viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': `${title}: ${points.map((p) => `${fmtDate(p.date)} ${pct(p)}%`).join(', ')}`,
  });

  // Recessive grid + y labels
  const ticks = compact ? [0, 100] : [0, 50, 100];
  for (const v of ticks) {
    svg.append(el('line', { x1: m.left, x2: m.left + iw, y1: y(v), y2: y(v), class: 'grid' }));
    const t = el('text', { x: m.left - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' });
    t.textContent = `${v}%`;
    svg.append(t);
  }
  // X labels: first and last date only
  const xl = (key, t, anchor) => {
    const n = el('text', { x: x(t), y: height - 6, 'text-anchor': anchor, class: 'axis' });
    n.textContent = fmtDate(key);
    svg.append(n);
  };
  xl(points[0].date, t0, points.length === 1 ? 'middle' : 'start');
  if (points.length > 1) xl(points[points.length - 1].date, t1, 'end');

  // Line
  if (points.length > 1) {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(pct(p)).toFixed(1)}`).join('');
    svg.append(el('path', { d, class: 'series-line' }));
  }
  // Dots: every point when sparse, otherwise only the end
  points.forEach((p, i) => {
    if (points.length <= 31 || i === points.length - 1) {
      svg.append(el('circle', { cx: x(times[i]), cy: y(pct(p)), r: 4, class: 'series-dot' }));
    }
  });
  // End value label
  const last = points[points.length - 1];
  const endLabel = el('text', { x: x(t1) + 8, y: y(pct(last)) + 4, class: 'end-label' });
  endLabel.textContent = `${pct(last)}%`;
  svg.append(endLabel);

  // Hover layer
  const cross = el('line', { y1: m.top, y2: m.top + ih, class: 'crosshair', visibility: 'hidden' });
  const focusDot = el('circle', { r: 5, class: 'series-dot focus', visibility: 'hidden' });
  svg.append(cross, focusDot);
  const hit = el('rect', { x: m.left - 10, y: 0, width: iw + 20, height, fill: 'transparent' });
  svg.append(hit);

  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;

  const show = (evt) => {
    const box = svg.getBoundingClientRect();
    const px = evt.clientX - box.left;
    let best = 0;
    times.forEach((t, i) => { if (Math.abs(x(t) - px) < Math.abs(x(times[best]) - px)) best = i; });
    const p = points[best];
    const cx = x(times[best]);
    const cy = y(pct(p));
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    focusDot.setAttribute('cx', cx); focusDot.setAttribute('cy', cy); focusDot.setAttribute('visibility', 'visible');
    tip.innerHTML = `<strong>${fmtDate(p.date, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
      <span>${title}: <b>${pct(p)}%</b></span><span>${p.right} of ${p.total} right first time</span>`;
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(cx - tw / 2, 0), width - tw)}px`;
    tip.style.top = `${Math.max(cy - tip.offsetHeight - 12, 0)}px`;
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); focusDot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', hide);

  host.append(svg, tip);
}
