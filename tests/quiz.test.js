import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  createSession, recordAnswer, isDone, currentId, isCorrect, shuffleOptions, stats, validateExam,
  answerLengthStats,
} from '../js/quiz.js';
import { loadRegistry, loadExam, dataFiles } from './load.js';

// Deterministic RNG for repeatable tests.
function seeded(seed = 42) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
}

test('correct answers master questions until done', () => {
  let s = createSession('x', ['a', 'b', 'c'], seeded());
  while (!isDone(s)) s = recordAnswer(s, true);
  assert.equal(s.mastered.length, 3);
  assert.equal(s.attempts, 3);
  assert.ok(s.finishedAt);
});

test('a missed question is rotated back in later, not immediately', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `q${i}`);
  let s = createSession('x', ids, seeded());
  const missed = currentId(s);
  s = recordAnswer(s, false, seeded(7));
  assert.notEqual(currentId(s), missed);
  const pos = s.queue.indexOf(missed);
  assert.ok(pos >= 4 && pos <= 8, `reinserted at ${pos}`);
  assert.equal(s.queue.length, 20);
  assert.equal(s.misses[missed], 1);
});

test('missed question near the end of the queue goes to the end', () => {
  let s = createSession('x', ['a', 'b'], seeded());
  const first = currentId(s);
  s = recordAnswer(s, false);
  assert.deepEqual(s.queue[s.queue.length - 1], first);
});

test('the session only ends once every question is answered correctly', () => {
  let s = createSession('x', ['a', 'b', 'c', 'd'], seeded());
  const rng = seeded(3);
  let guard = 0;
  while (!isDone(s) && guard++ < 1000) s = recordAnswer(s, rng() > 0.5);
  assert.ok(isDone(s));
  assert.deepEqual([...s.mastered].sort(), ['a', 'b', 'c', 'd']);
  const st = stats(s);
  assert.equal(st.mastered, 4);
  assert.equal(st.attempts, s.attempts);
});

test('recordAnswer does not mutate input', () => {
  const s = createSession('x', ['a', 'b', 'c'], seeded());
  const before = JSON.stringify(s);
  recordAnswer(s, false);
  assert.equal(JSON.stringify(s), before);
});

test('isCorrect handles single and multi-select', () => {
  assert.ok(isCorrect([2], [2]));
  assert.ok(!isCorrect([1], [2]));
  assert.ok(isCorrect([3, 0], [0, 3]));
  assert.ok(!isCorrect([0], [0, 3]));
  assert.ok(!isCorrect([0, 1, 3], [0, 3]));
});

test('shuffleOptions maps answers to display positions', () => {
  const q = { options: ['w', 'x', 'y', 'z'], answer: [1, 3] };
  const { order, answer } = shuffleOptions(q, seeded(9));
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  assert.deepEqual(answer.map((k) => q.options[order[k]]).sort(), ['x', 'z']);
});

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

for (const { id } of loadRegistry()) {
  const exam = loadExam(id);
  test(`question bank ${id} is valid`, () => {
    assert.deepEqual(validateExam(exam), []);
    assert.ok(exam.questions.length >= 150, `expected 150+ questions, got ${exam.questions.length}`);
    for (const d of exam.domains) {
      assert.ok(exam.questions.some((q) => q.domainId === d.id), `domain ${d.id} has no questions`);
    }
  });
  test(`${id}: the correct answer is not given away by its length`, () => {
    const s = answerLengthStats(exam.questions);
    assert.ok(s.longestShare <= 0.35, `correct option is the longest in ${(s.longestShare * 100).toFixed(0)}% of questions`);
    assert.ok(s.meanRatio <= 1.2, `correct options are on average ${s.meanRatio.toFixed(2)}x as long as wrong ones`);
  });
}

test('every file the app fetches is precached by the service worker', () => {
  for (const f of dataFiles()) assert.ok(sw.includes(`'${f}'`), `sw.js does not precache ${f}`);
});

test('every file the service worker precaches exists', () => {
  const paths = [...sw.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => /\.(html|css|js|json|webmanifest|svg|png)$/.test(p));
  for (const p of paths) assert.ok(existsSync(new URL(`../${p}`, import.meta.url)), `missing ${p}`);
});
