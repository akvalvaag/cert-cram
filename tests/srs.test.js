import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAnswer, dueIds, missedIds, masteredIds, nextDue, addDays, startOfDay, INTERVAL_DAYS, MAX_BOX } from '../js/srs.js';
import * as hist from '../js/history.js';
import { createSession, recordAnswer, isFirstAttempt, currentId } from '../js/quiz.js';

const NOW = new Date(2026, 11, 15, 14, 30).getTime();
const DAY = 86400000;

test('right on the first try climbs the boxes with growing intervals', () => {
  let c;
  let t = NOW;
  for (let box = 1; box <= MAX_BOX + 2; box++) {
    c = applyAnswer(c, { correct: true, firstTry: true, now: t });
    const expected = Math.min(box, MAX_BOX);
    assert.equal(c.box, expected);
    assert.equal(c.due, addDays(t, INTERVAL_DAYS[expected]));
    t = c.due;
  }
});

test('reviews unlock at the start of the day', () => {
  const c = applyAnswer(undefined, { correct: true, firstTry: true, now: NOW });
  assert.equal(c.due, startOfDay(NOW) + DAY);
  assert.deepEqual(dueIds({ a: c }, ['a'], startOfDay(NOW) + DAY + 3600000), ['a'], 'due next morning');
  assert.deepEqual(dueIds({ a: c }, ['a'], NOW + 9 * 3600000), [], 'not due later the same day');
});

test('a miss resets the card; getting it right later restarts at box 1', () => {
  let c = { box: 4, due: NOW, right: 4, wrong: 0, lastSeen: null };
  c = applyAnswer(c, { correct: false, firstTry: true, now: NOW });
  assert.equal(c.box, 0);
  assert.equal(c.due, null);
  assert.equal(c.wrong, 1);
  c = applyAnswer(c, { correct: true, firstTry: false, now: NOW });
  assert.equal(c.box, 1);
  assert.equal(c.due, addDays(NOW, 1));
});

test('mastered, missed and next-due queries', () => {
  const cards = {
    a: { box: 2, due: NOW - 1, right: 2, wrong: 0 },
    b: { box: 1, due: NOW + 5 * DAY, right: 1, wrong: 1 },
    c: { box: 0, due: null, right: 0, wrong: 2 },
  };
  const all = ['a', 'b', 'c', 'd'];
  assert.deepEqual(masteredIds(cards, all), ['a', 'b']);
  assert.deepEqual(missedIds(cards, all), ['b', 'c']);
  assert.deepEqual(dueIds(cards, all, NOW), ['a']);
  assert.equal(nextDue(cards, all, NOW), NOW + 5 * DAY);
});

test('isFirstAttempt is false after a miss or a correct answer in the session', () => {
  let s = createSession('x', ['a', 'b', 'c', 'd', 'e', 'f'], () => 0.5);
  const first = currentId(s);
  assert.ok(isFirstAttempt(s, first));
  s = recordAnswer(s, false, () => 0);
  assert.ok(!isFirstAttempt(s, first));
  const second = currentId(s);
  s = recordAnswer(s, true);
  assert.ok(!isFirstAttempt(s, second));
});

test('history aggregates first-try answers per day and domain', () => {
  let h = {};
  h = hist.recordAnswer(h, 'net', true, NOW);
  h = hist.recordAnswer(h, 'net', false, NOW);
  h = hist.recordAnswer(h, 'sto', true, NOW);
  h = hist.recordAnswer(h, 'sto', true, NOW + DAY);
  assert.deepEqual(h[hist.dateKey(NOW)], { net: [1, 2], sto: [1, 1] });
  assert.deepEqual(hist.series(h).map((p) => [p.right, p.total]), [[2, 3], [1, 1]]);
  assert.deepEqual(hist.series(h, 'net').map((p) => [p.right, p.total]), [[1, 2]]);
  assert.deepEqual(hist.totals(h, 'sto'), { right: 2, total: 2 });
});
