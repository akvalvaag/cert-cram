import {
  createSession, currentId, isDone, recordAnswer, isCorrect, shuffleOptions, stats,
} from './quiz.js';

const app = document.getElementById('app');
const STORAGE_PREFIX = 'certcram:session:';
const LETTERS = 'ABCDEFGHIJ';

let exams = [];            // registry entries with loaded question banks
let view = { name: 'home' };

// ---------- storage ----------
function loadSession(examId) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + examId);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveSession(session) {
  localStorage.setItem(STORAGE_PREFIX + session.examId, JSON.stringify(session));
}
function clearSession(examId) {
  localStorage.removeItem(STORAGE_PREFIX + examId);
}

/** Drop ids that no longer exist in the bank (e.g. after a content update). */
function reconcile(session, exam) {
  const valid = new Set(exam.questions.map((q) => q.id));
  const queue = session.queue.filter((id) => valid.has(id));
  const mastered = session.mastered.filter((id) => valid.has(id));
  const known = new Set([...queue, ...mastered]);
  // Questions added to the bank after the session started join the end of the queue.
  const added = exam.questions.map((q) => q.id).filter((id) => !known.has(id));
  const finished = session.queue.length === 0;
  if (finished) return session; // keep finished sessions intact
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
function pct(n, d) { return d ? Math.round((n / d) * 100) : 0; }

// ---------- data ----------
async function loadExams() {
  const res = await fetch('data/exams.json');
  const registry = await res.json();
  exams = await Promise.all(registry.map(async (entry) => {
    const r = await fetch(`data/exams/${entry.file}`);
    return { ...entry, ...(await r.json()) };
  }));
}

// ---------- views ----------
function render() {
  window.scrollTo(0, 0);
  app.replaceChildren();
  if (view.name === 'home') renderHome();
  else if (view.name === 'quiz') renderQuiz();
  else if (view.name === 'done') renderDone();
}

function renderHome() {
  const cards = exams.map((exam) => {
    const s = loadSession(exam.id);
    let status = `${exam.questions.length} questions`;
    let action = 'Start';
    if (s && !isDone(s)) {
      status = `${s.mastered.length} / ${s.total} mastered · in progress`;
      action = 'Resume';
    } else if (s && isDone(s)) {
      status = `Completed · ${exam.questions.length} questions`;
      action = 'Cram again';
    }
    const progress = s ? pct(s.mastered.length, s.total) : 0;
    return `
      <li class="exam-card">
        <button class="exam-open" data-exam="${esc(exam.id)}">
          <span class="exam-vendor">${esc(exam.vendor)}</span>
          <span class="exam-code">${esc(exam.code)}</span>
          <span class="exam-name">${esc(exam.name)}</span>
          <span class="exam-desc">${esc(exam.description)}</span>
          <span class="bar"><span style="width:${progress}%"></span></span>
          <span class="exam-status">${esc(status)}</span>
          <span class="exam-action">${action} →</span>
        </button>
        ${s ? `<button class="link reset" data-reset="${esc(exam.id)}">Reset progress</button>` : ''}
      </li>`;
  }).join('');

  app.append(h(`
    <header class="top">
      <h1>Cert Cram</h1>
      <p class="sub">Pick an exam. Missed questions come back until you get every one right.</p>
    </header>
    <ul class="exam-list">${cards}</ul>
    <footer class="foot">Works offline once loaded. Progress is stored on this device.</footer>
  `));

  app.querySelectorAll('[data-exam]').forEach((btn) => btn.addEventListener('click', () => openExam(btn.dataset.exam)));
  app.querySelectorAll('[data-reset]').forEach((btn) => btn.addEventListener('click', () => {
    if (confirm('Reset your progress for this exam?')) { clearSession(btn.dataset.reset); render(); }
  }));
}

function openExam(examId) {
  const exam = exams.find((e) => e.id === examId);
  let s = loadSession(examId);
  if (!s || isDone(s)) {
    s = createSession(examId, exam.questions.map((q) => q.id));
  } else {
    s = reconcile(s, exam);
  }
  saveSession(s);
  view = { name: isDone(s) ? 'done' : 'quiz', examId };
  render();
}

function renderQuiz() {
  const exam = exams.find((e) => e.id === view.examId);
  const session = loadSession(exam.id);
  if (isDone(session)) { view = { name: 'done', examId: exam.id }; return render(); }

  const q = exam.questions.find((x) => x.id === currentId(session));
  const { order, answer } = shuffleOptions(q);
  const multi = q.answer.length > 1;
  const seenBefore = session.misses[q.id] > 0;
  const progress = pct(session.mastered.length, session.total);

  app.append(h(`
    <header class="quiz-top">
      <button class="link back" aria-label="Back to exams">← Exams</button>
      <span class="quiz-code">${esc(exam.code)}</span>
    </header>
    <div class="progress">
      <div class="bar"><span style="width:${progress}%"></span></div>
      <div class="progress-text">
        <span><strong>${session.mastered.length}</strong> / ${session.total} mastered</span>
        <span>${session.queue.length} left in rotation</span>
      </div>
    </div>
    <article class="question">
      <div class="tags">
        <span class="tag">${esc(q.domain)}</span>
        ${seenBefore ? `<span class="tag retry">Retry · missed ${session.misses[q.id]}×</span>` : ''}
      </div>
      <h2 class="q-text">${fmt(q.q)}</h2>
      ${multi ? `<p class="hint">Select ${q.answer.length}.</p>` : ''}
      <ol class="options">
        ${order.map((orig, k) => `
          <li><button class="option" data-pos="${k}" aria-pressed="false">
            <span class="letter">${LETTERS[k]}</span><span class="opt-text">${fmt(q.options[orig])}</span>
          </button></li>`).join('')}
      </ol>
      ${multi ? '<button class="primary submit" disabled>Check answer</button>' : ''}
      <div class="reveal" hidden></div>
    </article>
    <p class="kbd-hint">Keys: ${LETTERS.slice(0, order.length).split('').join(' ')} to answer${multi ? ', Enter to check' : ''} · Enter for next</p>
  `));

  const optionBtns = [...app.querySelectorAll('.option')];
  const submitBtn = app.querySelector('.submit');
  const reveal = app.querySelector('.reveal');
  const selected = new Set();
  let answered = false;

  const submit = () => {
    if (answered || selected.size === 0) return;
    answered = true;
    const picks = [...selected];
    const correct = isCorrect(picks, answer);
    optionBtns.forEach((btn, k) => {
      btn.disabled = true;
      if (answer.includes(k)) btn.classList.add('correct');
      else if (selected.has(k)) btn.classList.add('wrong');
    });
    if (submitBtn) submitBtn.hidden = true;

    const updated = recordAnswer(session, correct);
    saveSession(updated);

    reveal.hidden = false;
    reveal.className = `reveal ${correct ? 'ok' : 'bad'}`;
    reveal.replaceChildren(h(`
      <p class="verdict">${correct ? '✓ Correct' : '✗ Not quite — this one will come back later.'}</p>
      ${correct ? '' : `<p class="answer-line">Answer: ${answer.map((k) => LETTERS[k]).sort().join(', ')}</p>`}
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
  app.querySelector('.back').addEventListener('click', () => { view = { name: 'home' }; render(); });

  keyHandler = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const idx = LETTERS.indexOf(e.key.toUpperCase());
    if (!answered && idx >= 0 && idx < optionBtns.length) { optionBtns[idx].click(); e.preventDefault(); }
    else if (e.key === 'Enter') {
      if (answered) { render(); e.preventDefault(); }
      else if (multi && !submitBtn.disabled) { submit(); e.preventDefault(); }
    }
  };
}

function renderDone() {
  const exam = exams.find((e) => e.id === view.examId);
  const session = loadSession(exam.id);
  const st = stats(session);
  const minutes = session.finishedAt ? Math.max(1, Math.round((session.finishedAt - session.startedAt) / 60000)) : null;
  const hardest = st.hardest.slice(0, 5).map((id) => exam.questions.find((q) => q.id === id)).filter(Boolean);

  app.append(h(`
    <header class="quiz-top">
      <button class="link back">← Exams</button>
      <span class="quiz-code">${esc(exam.code)}</span>
    </header>
    <section class="done">
      <div class="trophy" aria-hidden="true">🎓</div>
      <h2>All ${st.total} questions mastered!</h2>
      <dl class="stats">
        <div><dt>First-try correct</dt><dd>${pct(st.firstTryCorrect, st.total)}%</dd></div>
        <div><dt>Total answers</dt><dd>${st.attempts}</dd></div>
        <div><dt>Questions missed at least once</dt><dd>${st.missedCount}</dd></div>
        ${minutes ? `<div><dt>Time</dt><dd>${minutes} min</dd></div>` : ''}
      </dl>
      ${hardest.length ? `
        <h3>Your toughest questions</h3>
        <ul class="hardest">${hardest.map((q) => `<li><span class="tag">missed ${session.misses[q.id]}×</span> ${fmt(q.q)}</li>`).join('')}</ul>` : ''}
      <button class="primary again">Cram again</button>
    </section>
  `));
  app.querySelector('.back').addEventListener('click', () => { view = { name: 'home' }; render(); });
  app.querySelector('.again').addEventListener('click', () => {
    clearSession(exam.id);
    openExam(exam.id);
  });
}

let keyHandler = null;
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
    app.replaceChildren(h(`<p class="error">Could not load the exams. Check your connection and reload.</p>`));
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
  }
})();
