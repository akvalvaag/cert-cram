import {
  createSession, currentId, isDone, isFirstAttempt, recordAnswer, isCorrect, shuffleOptions, stats,
} from './quiz.js';
import {
  applyAnswer, dueIds, missedIds, masteredIds, nextDue, INTERVAL_DAYS,
} from './srs.js';
import * as hist from './history.js';
import { renderLineChart, fmtDate } from './charts.js';

const app = document.getElementById('app');
// Options are labelled 1, 2, 3... and picked with the number keys (the letters a, b, c... still work).
const LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const LETTER_KEYS = 'abcdefghi';

let exams = [];
let view = { name: 'home' };
let keyHandler = null;

// ---------- storage ----------
const key = (examId, part) => `certcram:v2:${examId}:${part}`;
function read(examId, part, fallback) {
  try {
    const raw = localStorage.getItem(key(examId, part));
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function write(examId, part, value) {
  if (value === null) localStorage.removeItem(key(examId, part));
  else localStorage.setItem(key(examId, part), JSON.stringify(value));
}
const loadSession = (examId) => read(examId, 'session', null);
const saveSession = (s) => write(s.examId, 'session', s);
const loadCards = (examId) => read(examId, 'cards', {});
const loadHistory = (examId) => read(examId, 'history', {});

/** Drop ids that no longer exist in the bank; in "all" mode, newly added questions join the queue. */
function reconcile(session, exam) {
  if (isDone(session)) return session;
  const valid = new Set(exam.questions.map((q) => q.id));
  const queue = session.queue.filter((id) => valid.has(id));
  const mastered = session.mastered.filter((id) => valid.has(id));
  let added = [];
  if (session.mode === 'all') {
    const known = new Set([...queue, ...mastered]);
    added = exam.questions.map((q) => q.id).filter((id) => !known.has(id));
  }
  return { ...session, queue: [...queue, ...added], mastered, total: queue.length + added.length + mastered.length };
}

// ---------- helpers ----------
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** Escape, then render `inline code` and line breaks. */
function fmt(s) {
  return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>');
}
function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content;
}
const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const examById = (id) => exams.find((e) => e.id === id);
const ids = (questions) => questions.map((q) => q.id);

function relativeDay(ts) {
  const days = Math.round((ts - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return `in ${days} days`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function meter(value, label) {
  return `<span class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}" aria-label="${esc(label)}"><span style="width:${value}%"></span></span>`;
}

// ---------- data ----------
async function loadExams() {
  const registry = await (await fetch('data/exams.json')).json();
  exams = await Promise.all(registry.map(async ({ id }) => {
    const meta = await (await fetch(`data/exams/${id}/exam.json`)).json();
    const parts = await Promise.all(meta.domains.map(async (d) => {
      const { questions } = await (await fetch(`data/exams/${id}/${d.file}`)).json();
      return questions.map((q) => ({ ...q, domain: d.name, domainId: d.id }));
    }));
    return { ...meta, questions: parts.flat() };
  }));
}

// ---------- routing ----------
function go(next) {
  view = next;
  render();
}

function render() {
  window.scrollTo(0, 0);
  keyHandler = null;
  app.replaceChildren();
  ({ home: renderHome, exam: renderExam, quiz: renderQuiz, done: renderDone, progress: renderProgress })[view.name]();
}

function backButton(label, target) {
  return { html: `<button class="link back">← ${esc(label)}</button>`, bind: () => app.querySelector('.back').addEventListener('click', () => go(target)) };
}

// ---------- home ----------
function renderHome() {
  const cards = exams.map((exam) => {
    const c = loadCards(exam.id);
    const all = ids(exam.questions);
    const mastered = masteredIds(c, all).length;
    const due = dueIds(c, all).length;
    const s = loadSession(exam.id);
    const bits = [`${mastered} / ${all.length} mastered`];
    if (due) bits.push(`<span class="due">${due} due for review</span>`);
    if (s && !isDone(s)) bits.push('session in progress');
    return `
      <li>
        <button class="exam-open card" data-exam="${esc(exam.id)}">
          <span class="exam-vendor">${esc(exam.vendor)}</span>
          <span class="exam-code">${esc(exam.code)}</span>
          <span class="exam-name">${esc(exam.name)}</span>
          <span class="exam-desc">${esc(exam.description)}</span>
          ${meter(pct(mastered, all.length), `${exam.code} mastered`)}
          <span class="exam-status">${bits.join(' · ')}</span>
        </button>
      </li>`;
  }).join('');

  app.append(h(`
    <header class="top">
      <h1>Cert Cram</h1>
      <p class="sub">Pick an exam. Missed questions come back until you get every one right, and mastered ones return for review a few days later.</p>
    </header>
    <ul class="exam-list">${cards}</ul>
    <footer class="foot">Works offline once loaded. Progress is stored on this device.</footer>
  `));
  app.querySelectorAll('[data-exam]').forEach((btn) => btn.addEventListener('click', () => go({ name: 'exam', examId: btn.dataset.exam })));
}

// ---------- exam overview ----------
function renderExam() {
  const exam = examById(view.examId);
  const c = loadCards(exam.id);
  const history = loadHistory(exam.id);
  const all = ids(exam.questions);
  const due = dueIds(c, all);
  const missed = missedIds(c, all);
  const next = nextDue(c, all);
  const s = loadSession(exam.id);
  const active = s && !isDone(s) ? s : null;
  const back = backButton('Exams', { name: 'home' });

  const domainRows = exam.domains.map((d) => {
    const qs = ids(exam.questions.filter((q) => q.domainId === d.id));
    const m = masteredIds(c, qs).length;
    const t = hist.totals(history, d.id);
    return `
      <li><button class="row card" data-start="domain" data-domain="${esc(d.id)}">
        <span class="row-main">
          <span class="row-title">${esc(d.name)}</span>
          <span class="row-sub">${d.weight ? `${esc(d.weight)} of exam · ` : ''}${plural(qs.length, 'question')}${t.total ? ` · ${pct(t.right, t.total)}% first try` : ''}</span>
          ${meter(pct(m, qs.length), `${d.name} mastered`)}
        </span>
        <span class="row-figure">${pct(m, qs.length)}%</span>
      </button></li>`;
  }).join('');

  app.append(h(`
    <header class="quiz-top">${back.html}<span class="quiz-code">${esc(exam.code)}</span></header>
    <section class="exam-head">
      <span class="exam-vendor">${esc(exam.vendor)}</span>
      <h1 class="exam-title">${esc(exam.name)}</h1>
      <p class="exam-desc">${esc(exam.description)}</p>
    </section>
    ${active ? `
      <button class="primary resume">
        Continue: ${esc(active.label)}
        <span class="btn-sub">${active.mastered.length} / ${active.total} mastered · ${active.queue.length} left</span>
      </button>` : ''}
    <h2 class="section">Start a session</h2>
    <ul class="rows">
      <li><button class="row card" data-start="all">
        <span class="row-main"><span class="row-title">Cram everything</span>
        <span class="row-sub">All ${exam.questions.length} questions, until every one is right</span></span>
        <span class="row-figure">${exam.questions.length}</span>
      </button></li>
      <li><button class="row card" data-start="review" ${due.length ? '' : 'disabled'}>
        <span class="row-main"><span class="row-title">Review due questions</span>
        <span class="row-sub">${due.length ? 'Mastered questions whose review date has come' : next ? `Nothing due. Next review ${relativeDay(next)}` : 'Questions you master come back here after a few days'}</span></span>
        <span class="row-figure">${due.length}</span>
      </button></li>
      <li><button class="row card" data-start="missed" ${missed.length ? '' : 'disabled'}>
        <span class="row-main"><span class="row-title">Missed before</span>
        <span class="row-sub">${missed.length ? 'Questions you have got wrong at least once' : 'Nothing missed yet'}</span></span>
        <span class="row-figure">${missed.length}</span>
      </button></li>
    </ul>
    <h2 class="section">Drill one topic area</h2>
    <ul class="rows">${domainRows}</ul>
    <button class="secondary progress-btn">View progress</button>
    <p class="srs-note">Spaced repetition: a question you get right on the first try comes back for review after ${INTERVAL_DAYS.slice(1).join(', ')} days as you keep getting it right. A miss sends it back to the start.</p>
    <button class="link reset">Reset all progress for this exam</button>
  `));

  back.bind();
  app.querySelector('.resume')?.addEventListener('click', () => go({ name: 'quiz', examId: exam.id }));
  app.querySelector('.progress-btn').addEventListener('click', () => go({ name: 'progress', examId: exam.id }));
  app.querySelectorAll('[data-start]').forEach((btn) => btn.addEventListener('click', () => {
    const mode = btn.dataset.start;
    let pick = all;
    let meta = { mode, label: 'All questions' };
    if (mode === 'review') { pick = due; meta.label = 'Review due questions'; }
    if (mode === 'missed') { pick = missed; meta.label = 'Missed before'; }
    if (mode === 'domain') {
      const d = exam.domains.find((x) => x.id === btn.dataset.domain);
      pick = ids(exam.questions.filter((q) => q.domainId === d.id));
      meta = { mode, domain: d.id, label: d.name };
    }
    startSession(exam, pick, meta);
  }));
  app.querySelector('.reset').addEventListener('click', () => {
    if (!confirm(`Reset all progress, reviews and history for ${exam.code}?`)) return;
    for (const part of ['session', 'cards', 'history']) write(exam.id, part, null);
    render();
  });
}

function startSession(exam, pick, meta) {
  const current = loadSession(exam.id);
  if (current && !isDone(current) && current.mastered.length + Object.keys(current.misses).length > 0) {
    const sameKind = current.mode === meta.mode && current.domain === (meta.domain || null);
    const msg = sameKind
      ? `Restart "${current.label}"? You have ${current.queue.length} questions left in it.`
      : `Replace your session "${current.label}" (${current.queue.length} left) with "${meta.label}"?`;
    if (!confirm(msg)) return;
  }
  saveSession(createSession(exam.id, pick, Math.random, meta));
  go({ name: 'quiz', examId: exam.id });
}

// ---------- quiz ----------
function renderQuiz() {
  const exam = examById(view.examId);
  let session = loadSession(exam.id);
  if (!session) return go({ name: 'exam', examId: exam.id });
  session = reconcile(session, exam);
  saveSession(session);
  if (isDone(session)) return go({ name: 'done', examId: exam.id });

  const q = exam.questions.find((x) => x.id === currentId(session));
  const { order, answer } = shuffleOptions(q);
  const multi = q.answer.length > 1;
  const missedHere = session.misses[q.id] || 0;
  const back = backButton(exam.code, { name: 'exam', examId: exam.id });

  app.append(h(`
    <header class="quiz-top">${back.html}<span class="quiz-code">${esc(session.label)}</span></header>
    <div class="progress">
      ${meter(pct(session.mastered.length, session.total), 'Session progress')}
      <span class="progress-text" title="${session.mastered.length} of ${session.total} mastered, ${session.queue.length} left in rotation"><strong>${session.mastered.length}</strong>/${session.total} · ${session.queue.length} left</span>
    </div>
    <article class="question card">
      <div class="tags">
        <span class="tag">${esc(q.domain)}</span>
        ${missedHere ? `<span class="tag retry">Retry · missed ${missedHere}×</span>` : ''}
      </div>
      <h2 class="q-text">${fmt(q.q)}</h2>
      ${multi ? `<p class="hint">Select ${q.answer.length}.</p>` : ''}
      <ol class="options">
        ${order.map((orig, k) => `
          <li><button class="option" data-pos="${k}" aria-pressed="false">
            <span class="letter">${LABELS[k]}</span><span class="opt-text">${fmt(q.options[orig])}</span>
          </button></li>`).join('')}
      </ol>
      ${multi ? '<button class="primary submit" disabled>Check answer</button>' : ''}
      <div class="reveal" hidden></div>
    </article>
    <p class="kbd-hint">Keys: <kbd>1</kbd>–<kbd>${order.length}</kbd> to ${multi ? 'select, <kbd>Enter</kbd> to check' : 'answer'} · <kbd>Enter</kbd> or <kbd>Space</kbd> for next · <kbd>↑</kbd><kbd>↓</kbd> to move</p>
  `));
  back.bind();

  const optionBtns = [...app.querySelectorAll('.option')];
  const submitBtn = app.querySelector('.submit');
  const reveal = app.querySelector('.reveal');
  const selected = new Set();
  let answered = false;

  const submit = () => {
    if (answered || selected.size === 0) return;
    answered = true;
    const correct = isCorrect([...selected], answer);
    optionBtns.forEach((btn, k) => {
      btn.disabled = true;
      if (answer.includes(k)) btn.classList.add('correct');
      else if (selected.has(k)) btn.classList.add('wrong');
    });
    if (submitBtn) submitBtn.hidden = true;

    // Spaced repetition card + first-try history, then the session itself.
    const firstTry = isFirstAttempt(session, q.id);
    const cards = loadCards(exam.id);
    write(exam.id, 'cards', { ...cards, [q.id]: applyAnswer(cards[q.id], { correct, firstTry }) });
    if (firstTry) write(exam.id, 'history', hist.recordAnswer(loadHistory(exam.id), q.domainId, correct));
    const updated = recordAnswer(session, correct);
    saveSession(updated);

    reveal.hidden = false;
    reveal.className = `reveal ${correct ? 'ok' : 'bad'}`;
    reveal.replaceChildren(h(`
      <p class="verdict">${correct ? '✓ Correct' : '✗ Not quite. This one will come back later.'}</p>
      ${correct ? '' : `<p class="answer-line">Answer: ${answer.map((k) => LABELS[k]).sort().join(', ')}</p>`}
      <p class="explanation">${fmt(q.explanation)}</p>
      <button class="primary next">${isDone(updated) ? 'Finish' : 'Next question'}</button>
    `));
    const next = reveal.querySelector('.next');
    next.addEventListener('click', () => render());
    next.focus({ preventScroll: true });
    reveal.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  optionBtns.forEach((btn, k) => btn.addEventListener('click', () => {
    if (answered) return;
    if (!multi) { selected.add(k); return submit(); }
    if (selected.has(k)) selected.delete(k); else selected.add(k);
    btn.classList.toggle('selected', selected.has(k));
    btn.setAttribute('aria-pressed', selected.has(k));
    submitBtn.disabled = selected.size !== q.answer.length;
  }));
  submitBtn?.addEventListener('click', submit);

  keyHandler = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const key = e.key.toLowerCase();
    // Match the physical key too, so the numpad works with NumLock off and AZERTY digits work without Shift.
    const code = /^(?:Digit|Numpad)([1-9])$/.exec(e.code || '');
    let idx = code ? Number(code[1]) - 1 : LABELS.indexOf(key);
    if (idx < 0 && key.length === 1) idx = LETTER_KEYS.indexOf(key);
    const confirmKey = key === 'enter' || key === ' ';
    const onOption = optionBtns.includes(document.activeElement);

    if (!answered && idx >= 0 && idx < optionBtns.length) {
      optionBtns[idx].click();
      e.preventDefault();
    } else if (!answered && (key === 'arrowdown' || key === 'arrowup')) {
      // Walk focus through the options; Space (or Enter on single-answer questions) picks the focused one.
      const n = optionBtns.length;
      const at = optionBtns.indexOf(document.activeElement);
      const to = at < 0 ? (key === 'arrowdown' ? 0 : n - 1) : (at + (key === 'arrowdown' ? 1 : -1) + n) % n;
      optionBtns[to].focus();
      e.preventDefault();
    } else if (confirmKey && answered) {
      render();
      e.preventDefault();
    } else if (multi && !submitBtn.disabled && (key === 'enter' || (key === ' ' && !onOption))) {
      // Enter always checks a multi-select answer; Space on a focused option toggles it instead.
      submit();
      e.preventDefault();
    }
  };
}

// ---------- done ----------
function renderDone() {
  const exam = examById(view.examId);
  const session = loadSession(exam.id);
  const st = stats(session);
  const minutes = session.finishedAt ? Math.max(1, Math.round((session.finishedAt - session.startedAt) / 60000)) : null;
  const hardest = st.hardest.slice(0, 5).map((id) => exam.questions.find((q) => q.id === id)).filter(Boolean);
  const cards = loadCards(exam.id);
  const next = nextDue(cards, session.mastered);
  const back = backButton(exam.code, { name: 'exam', examId: exam.id });

  app.append(h(`
    <header class="quiz-top">${back.html}<span class="quiz-code">${esc(session.label)}</span></header>
    <section class="done">
      <div class="trophy" aria-hidden="true">🎓</div>
      <h2>All ${plural(st.total, 'question')} mastered!</h2>
      <dl class="stats">
        <div><dt>First-try correct</dt><dd>${pct(st.firstTryCorrect, st.total)}%</dd></div>
        <div><dt>Total answers</dt><dd>${st.attempts}</dd></div>
        <div><dt>Missed at least once</dt><dd>${st.missedCount}</dd></div>
        ${minutes ? `<div><dt>Time</dt><dd>${minutes} min</dd></div>` : ''}
      </dl>
      ${next ? `<p class="srs-note">These questions come back for review starting ${relativeDay(next)}.</p>` : ''}
      ${hardest.length ? `
        <h3>Your toughest questions</h3>
        <ul class="hardest">${hardest.map((q) => `<li><span class="tag">missed ${session.misses[q.id]}×</span> ${fmt(q.q)}</li>`).join('')}</ul>` : ''}
      <button class="primary to-exam">Back to ${esc(exam.code)}</button>
      <button class="secondary to-progress">View progress</button>
    </section>
  `));
  back.bind();
  app.querySelector('.to-exam').addEventListener('click', () => go({ name: 'exam', examId: exam.id }));
  app.querySelector('.to-progress').addEventListener('click', () => go({ name: 'progress', examId: exam.id }));
}

// ---------- progress ----------
function renderProgress() {
  const exam = examById(view.examId);
  const cards = loadCards(exam.id);
  const history = loadHistory(exam.id);
  const all = ids(exam.questions);
  const mastered = masteredIds(cards, all).length;
  const due = dueIds(cards, all).length;
  const overall = hist.totals(history);
  const overallSeries = hist.series(history);
  const back = backButton(exam.code, { name: 'exam', examId: exam.id });

  const domainStats = exam.domains.map((d) => {
    const qs = ids(exam.questions.filter((q) => q.domainId === d.id));
    return { ...d, count: qs.length, mastered: masteredIds(cards, qs).length, totals: hist.totals(history, d.id), series: hist.series(history, d.id) };
  });

  const meterRows = domainStats.map((d) => `
    <li class="meter-row">
      <span class="meter-name">${esc(d.name)}</span>
      ${meter(pct(d.mastered, d.count), `${d.name} mastered`)}
      <span class="meter-fig">${pct(d.mastered, d.count)}%</span>
      <span class="meter-sub">${d.mastered} / ${d.count} mastered${d.totals.total ? ` · ${pct(d.totals.right, d.totals.total)}% first try (${d.totals.total} answered)` : ''}</span>
    </li>`).join('');

  const days = Object.keys(history).sort();
  const table = `
    <table class="data-table">
      <thead><tr><th scope="col">Day</th><th scope="col">All</th>${exam.domains.map((d) => `<th scope="col">${esc(d.name)}</th>`).join('')}</tr></thead>
      <tbody>${days.map((day) => {
        const cell = (domainId) => {
          const p = hist.series({ [day]: history[day] }, domainId)[0];
          return p ? `${pct(p.right, p.total)}% <span class="muted">(${p.right}/${p.total})</span>` : '<span class="muted">–</span>';
        };
        return `<tr><th scope="row">${fmtDate(day, { day: 'numeric', month: 'short', year: 'numeric' })}</th><td>${cell(null)}</td>${exam.domains.map((d) => `<td>${cell(d.id)}</td>`).join('')}</tr>`;
      }).join('')}</tbody>
    </table>`;

  app.append(h(`
    <header class="quiz-top">${back.html}<span class="quiz-code">Progress</span></header>
    <h1 class="exam-title">${esc(exam.code)} progress</h1>
    <dl class="stats kpis">
      <div><dt>Mastered</dt><dd>${mastered}<small> / ${all.length}</small></dd></div>
      <div><dt>First-try accuracy</dt><dd>${overall.total ? `${pct(overall.right, overall.total)}%` : '–'}</dd></div>
      <div><dt>Due for review</dt><dd>${due}</dd></div>
      <div><dt>Questions answered</dt><dd>${overall.total}</dd></div>
    </dl>

    <h2 class="section">Mastery by topic area</h2>
    <ul class="meter-list card">${meterRows}</ul>

    <h2 class="section">First-try accuracy over time</h2>
    ${overallSeries.length ? `
      <p class="chart-note">Share of questions answered right the first time they came up in a session, per day.</p>
      <div class="card chart" data-chart="all"></div>
      <h2 class="section">By topic area</h2>
      <div class="multiples">
        ${domainStats.map((d) => `
          <figure class="card multiple">
            <figcaption title="${esc(d.name)}">${esc(d.name)}</figcaption>
            ${d.series.length ? `<div class="chart" data-chart="${esc(d.id)}"></div>` : '<p class="muted empty">No answers yet</p>'}
          </figure>`).join('')}
      </div>
      <details class="table-view"><summary>Show as table</summary>${table}</details>
    ` : '<p class="muted empty card">Answer some questions and your accuracy will be charted here.</p>'}
  `));
  back.bind();

  const drawCharts = () => {
    app.querySelectorAll('[data-chart]').forEach((host) => {
      const id = host.dataset.chart;
      const points = id === 'all' ? overallSeries : domainStats.find((d) => d.id === id).series;
      renderLineChart(host, points, { compact: id !== 'all', title: id === 'all' ? 'First-try accuracy' : domainStats.find((d) => d.id === id).name });
    });
  };
  drawCharts();
  onResize = drawCharts;
}

let onResize = null;
let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (view.name === 'progress' && onResize) onResize(); }, 150);
});

document.addEventListener('keydown', (e) => {
  if (view.name === 'quiz' && keyHandler) keyHandler(e);
});

// ---------- boot ----------
(async function boot() {
  try {
    await loadExams();
    render();
  } catch (err) {
    console.error(err);
    app.replaceChildren(h('<p class="error">Could not load the exams. Check your connection and reload.</p>'));
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
  }
})();
