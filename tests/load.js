// Assemble exams from data/ the same way the app does, for tests.
import { readFileSync } from 'node:fs';

const root = new URL('../data/', import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root)));

export function loadRegistry() {
  return json('exams.json');
}

export function loadExam(id) {
  const meta = json(`exams/${id}/exam.json`);
  const questions = meta.domains.flatMap((d) => json(`exams/${id}/${d.file}`).questions
    .map((q) => ({ ...q, domain: d.name, domainId: d.id })));
  return { ...meta, questions };
}

/** Every data file the app fetches, relative to the site root. */
export function dataFiles() {
  return ['data/exams.json', ...loadRegistry().flatMap(({ id }) => [
    `data/exams/${id}/exam.json`,
    ...json(`exams/${id}/exam.json`).domains.map((d) => `data/exams/${id}/${d.file}`),
  ])];
}
