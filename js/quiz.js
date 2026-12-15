// Pure quiz engine: no DOM, no storage. Easy to unit test.

/** How far back in the queue a missed question is reinserted (min..max positions ahead). */
export const REQUEUE_MIN = 4;
export const REQUEUE_MAX = 8;

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Create a fresh session for the given question ids.
 * meta describes what is being drilled, e.g. { mode: 'domain', domain: 'storage', label: 'Storage' }.
 */
export function createSession(examId, questionIds, rng = Math.random, meta = {}) {
  return {
    examId,
    version: 2,
    mode: meta.mode || 'all',
    domain: meta.domain || null,
    label: meta.label || 'All questions',
    total: questionIds.length,
    queue: shuffle(questionIds, rng),
    mastered: [],
    attempts: 0,
    // id -> number of times answered wrong
    misses: {},
    startedAt: Date.now(),
    finishedAt: null,
  };
}

export function currentId(session) {
  return session.queue[0] ?? null;
}

export function isDone(session) {
  return session.queue.length === 0;
}

/** True when the question has not been answered yet in this session. */
export function isFirstAttempt(session, id) {
  return !session.misses[id] && !session.mastered.includes(id);
}

/**
 * Record an answer for the question at the head of the queue.
 * Correct: question is mastered and leaves the rotation.
 * Wrong: question is reinserted a few positions back so it comes around again later.
 * Returns a new session object (input is not mutated).
 */
export function recordAnswer(session, correct, rng = Math.random) {
  if (isDone(session)) return session;
  const [id, ...rest] = session.queue;
  const s = {
    ...session,
    attempts: session.attempts + 1,
    misses: { ...session.misses },
    mastered: session.mastered.slice(),
  };
  if (correct) {
    s.mastered.push(id);
    s.queue = rest;
  } else {
    s.misses[id] = (s.misses[id] || 0) + 1;
    const gap = REQUEUE_MIN + Math.floor(rng() * (REQUEUE_MAX - REQUEUE_MIN + 1));
    const pos = Math.min(gap, rest.length);
    s.queue = [...rest.slice(0, pos), id, ...rest.slice(pos)];
  }
  if (s.queue.length === 0) s.finishedAt = Date.now();
  return s;
}

/** Compare a set of selected option indices with the correct ones. */
export function isCorrect(selected, answer) {
  if (selected.length !== answer.length) return false;
  const a = new Set(answer);
  return selected.every((i) => a.has(i));
}

/**
 * Build a display order for a question's options.
 * Returns { order, answer } where order[k] is the original option index shown at position k
 * and answer holds the display positions of the correct options.
 */
export function shuffleOptions(question, rng = Math.random) {
  const order = shuffle(question.options.map((_, i) => i), rng);
  const answer = question.answer.map((orig) => order.indexOf(orig));
  return { order, answer };
}

export function stats(session) {
  const missedIds = Object.keys(session.misses);
  const firstTry = session.mastered.filter((id) => !session.misses[id]).length;
  return {
    total: session.total,
    mastered: session.mastered.length,
    remaining: session.queue.length,
    attempts: session.attempts,
    firstTryCorrect: firstTry,
    missedCount: missedIds.length,
    hardest: missedIds.sort((a, b) => session.misses[b] - session.misses[a]),
  };
}

/** Sanity-check a question bank; returns a list of problems (empty if valid). */
export function validateExam(exam) {
  const problems = [];
  const ids = new Set();
  for (const field of ['id', 'name', 'code', 'description', 'questions']) {
    if (!exam[field]) problems.push(`exam missing ${field}`);
  }
  for (const q of exam.questions || []) {
    const where = `question ${q.id ?? '?'}`;
    if (!q.id) problems.push(`${where}: missing id`);
    if (ids.has(q.id)) problems.push(`${where}: duplicate id`);
    ids.add(q.id);
    if (!q.q) problems.push(`${where}: missing text`);
    if (!q.domain) problems.push(`${where}: missing domain`);
    if (!q.explanation) problems.push(`${where}: missing explanation`);
    if (!Array.isArray(q.options) || q.options.length < 2) problems.push(`${where}: needs 2+ options`);
    if (!Array.isArray(q.answer) || q.answer.length < 1) problems.push(`${where}: needs answer`);
    else {
      if (new Set(q.answer).size !== q.answer.length) problems.push(`${where}: duplicate answer index`);
      for (const i of q.answer) {
        if (!Number.isInteger(i) || i < 0 || i >= (q.options || []).length) problems.push(`${where}: bad answer index ${i}`);
      }
      if (q.answer.length >= (q.options || []).length) problems.push(`${where}: every option is correct`);
    }
    if (new Set(q.options || []).size !== (q.options || []).length) problems.push(`${where}: duplicate options`);
  }
  return problems;
}

/**
 * How much the correct option stands out by length (single-answer questions only).
 * longestShare: fraction of questions where the correct option is strictly the longest (≈0.25 is chance with 4 options).
 * meanRatio: average of len(correct) / mean len(wrong options).
 */
export function answerLengthStats(questions) {
  const single = questions.filter((q) => q.answer.length === 1);
  let longest = 0;
  let ratioSum = 0;
  for (const q of single) {
    const lens = q.options.map((o) => o.length);
    const c = lens[q.answer[0]];
    const others = lens.filter((_, i) => i !== q.answer[0]);
    if (others.every((l) => c > l)) longest += 1;
    ratioSum += c / (others.reduce((a, b) => a + b, 0) / others.length);
  }
  return { count: single.length, longestShare: longest / single.length, meanRatio: ratioSum / single.length };
}
