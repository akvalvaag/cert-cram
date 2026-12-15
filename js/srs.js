// Spaced repetition (Leitner boxes). Pure functions, no storage.
//
// Every question has a card: { box, due, right, wrong, lastSeen }.
// - Answer right on the first try in a session -> move up a box, so the next review is further away.
// - Miss it -> back to box 0 (not scheduled) until you get it right; then it restarts at box 1.
// - box >= 1 means "mastered"; it becomes due again after INTERVAL_DAYS[box] days.

export const INTERVAL_DAYS = [0, 1, 3, 7, 16, 35, 60];
export const MAX_BOX = INTERVAL_DAYS.length - 1;
const DAY = 24 * 60 * 60 * 1000;

export function emptyCard() {
  return { box: 0, due: null, right: 0, wrong: 0, lastSeen: null };
}

/** Local midnight of the day `now` falls on. Reviews unlock at the start of a day. */
export function startOfDay(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(now, days) {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/**
 * Apply one answer to a card.
 * firstTry: whether this was the first time the question was answered in the current session.
 */
export function applyAnswer(card = emptyCard(), { correct, firstTry, now = Date.now() }) {
  const c = { ...emptyCard(), ...card, lastSeen: now };
  if (!correct) {
    c.wrong += 1;
    c.box = 0;
    c.due = null;
    return c;
  }
  c.right += 1;
  c.box = firstTry ? Math.min(c.box + 1, MAX_BOX) : 1;
  c.due = addDays(now, INTERVAL_DAYS[c.box]);
  return c;
}

export function isMastered(card) {
  return !!card && card.box >= 1;
}

/** Ids (from the given list) whose review date has arrived. */
export function dueIds(cards, ids, now = Date.now()) {
  return ids.filter((id) => cards[id] && cards[id].due !== null && cards[id].due <= now);
}

/** Ids that have been answered wrong at least once. */
export function missedIds(cards, ids) {
  return ids.filter((id) => cards[id] && cards[id].wrong > 0);
}

export function masteredIds(cards, ids) {
  return ids.filter((id) => isMastered(cards[id]));
}

/** Earliest future review time among the given ids, or null. */
export function nextDue(cards, ids, now = Date.now()) {
  let best = null;
  for (const id of ids) {
    const due = cards[id]?.due;
    if (due !== null && due !== undefined && due > now && (best === null || due < best)) best = due;
  }
  return best;
}
