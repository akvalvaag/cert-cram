// Cache version is replaced with the commit SHA by the deploy workflow.
const CACHE = 'certcram-__BUILD__';

const SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/quiz.js',
  'js/srs.js',
  'js/history.js',
  'js/charts.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'data/exams.json',
  'data/exams/ai-200/exam.json',
  'data/exams/ai-200/data.json',
  'data/exams/ai-200/containers.json',
  'data/exams/ai-200/services.json',
  'data/exams/ai-200/security.json',
  'data/exams/cka/exam.json',
  'data/exams/cka/troubleshooting.json',
  'data/exams/cka/architecture.json',
  'data/exams/cka/networking.json',
  'data/exams/cka/workloads.json',
  'data/exams/cka/storage.json',
  'data/exams/gh-200/exam.json',
  'data/exams/gh-200/workflows.json',
  'data/exams/gh-200/consume.json',
  'data/exams/gh-200/actions.json',
  'data/exams/gh-200/enterprise.json',
  'data/exams/gh-200/security.json',
  'data/exams/ccar-f/exam.json',
  'data/exams/ccar-f/agentic.json',
  'data/exams/ccar-f/tools.json',
  'data/exams/ccar-f/claude-code.json',
  'data/exams/ccar-f/prompting.json',
  'data/exams/ccar-f/context.json',
  'data/exams/ccar-p/exam.json',
  'data/exams/ccar-p/design.json',
  'data/exams/ccar-p/models.json',
  'data/exams/ccar-p/integration.json',
  'data/exams/ccar-p/evaluation.json',
  'data/exams/ccar-p/governance.json',
  'data/exams/ccar-p/devprod.json',
  'data/exams/ccar-p/lifecycle.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Stale-while-revalidate: answer from cache instantly (works offline), refresh in the background.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
