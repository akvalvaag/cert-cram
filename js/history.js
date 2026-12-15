// First-try accuracy history, aggregated per day and topic area. Pure functions, no storage.
// Shape: { "2026-12-15": { "<domainId>": [right, total], ... }, ... }

export function dateKey(now = Date.now()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function recordAnswer(history, domainId, correct, now = Date.now()) {
  const day = dateKey(now);
  const h = { ...history, [day]: { ...(history[day] || {}) } };
  const [right, total] = h[day][domainId] || [0, 0];
  h[day][domainId] = [right + (correct ? 1 : 0), total + 1];
  return h;
}

/** Daily points [{ date, right, total }] sorted by date, for one domain or (domainId = null) all domains. */
export function series(history, domainId = null) {
  return Object.keys(history).sort().map((date) => {
    let right = 0;
    let total = 0;
    for (const [d, [r, t]] of Object.entries(history[date])) {
      if (domainId === null || d === domainId) { right += r; total += t; }
    }
    return { date, right, total };
  }).filter((p) => p.total > 0);
}

/** Totals over all days, for one domain or all. */
export function totals(history, domainId = null) {
  return series(history, domainId).reduce((acc, p) => ({ right: acc.right + p.right, total: acc.total + p.total }), { right: 0, total: 0 });
}
