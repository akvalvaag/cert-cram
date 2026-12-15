# Cert Cram

A small installable PWA for cramming technical certification exams.

1. Pick an exam from the list.
2. Pick a session: everything, one topic area, questions due for review, or questions you've missed before.
3. Answer questions one by one. The correct answer and an explanation are shown after each one.
4. Questions you miss rotate back in a few questions later. The session is done when every question in it has been answered correctly.

Progress is saved on your device (localStorage), and the app works offline once it has loaded.

## Features

- **Topic drills.** Each exam is split into its official topic areas, each with a mastery meter. You can drill just one.
- **Missed before.** A session made of every question you've ever got wrong.
- **Spaced repetition.** A question you get right on the first try is scheduled for review after 1, 3, 7, 16, 35 and then 60 days, one step further each time you get it right again (Leitner boxes). A miss sends it back to the start. Due questions show up under *Review due questions*.
- **Progress page.** Mastery per topic area, first-try accuracy per day (overall and per topic area), and the same data as a table.
- **Keyboard shortcuts.** Press <kbd>1</kbd>–<kbd>9</kbd> (number row or numpad) to pick an option, <kbd>↑</kbd>/<kbd>↓</kbd> to move between options, and <kbd>Enter</kbd> or <kbd>Space</kbd> to go to the next question. On a multi-select question, the number keys toggle options and <kbd>Enter</kbd> checks the answer.
- **Phone-friendly.** On small screens the layout tightens so a question and its options fit on one screen, and the *Next question* button stays in reach at the bottom.
- **No giveaway answers.** The wrong options are written to be as specific as the right one. A test checks that the correct option is rarely the longest.

## Exams

| Code | Exam | Questions |
|------|------|-----------|
| AI-200 | Microsoft: Developing AI Cloud Solutions on Azure | 152 |
| CKA | CNCF: Certified Kubernetes Administrator | 154 |
| GH-200 | GitHub: GitHub Actions | 155 |
| CCAR-F | Anthropic: Claude Certified Architect – Foundations | 159 |
| CCAR-P | Anthropic: Claude Certified Architect – Professional | 156 |

All questions are original practice questions written against the public exam outlines. They are not real exam items.

## Run locally

```sh
npm start          # serves on http://localhost:8080
npm test           # engine, spaced-repetition and question bank tests
```

There's no build step: it's plain HTML, CSS and ES modules.

## Adding an exam

1. Create `data/exams/<id>/exam.json`:

   ```json
   {
     "id": "my-exam",
     "vendor": "Vendor",
     "code": "XYZ-101",
     "name": "Full exam name",
     "description": "One line about what it covers.",
     "source": "Where the topic areas come from.",
     "domains": [
       { "id": "basics", "name": "Basics", "weight": "40%", "file": "basics.json" }
     ]
   }
   ```

2. Create one file per topic area, e.g. `data/exams/<id>/basics.json`:

   ```json
   {
     "questions": [
       {
         "id": "x-ba-01",
         "q": "Question text (use `backticks` for code)",
         "options": ["Correct", "Wrong", "Wrong", "Wrong"],
         "answer": [0],
         "explanation": "Why the answer is correct."
       }
     ]
   }
   ```

   `answer` holds the indexes of the correct options. Put two or more indexes there for a "select N" question. Options are shuffled when shown. Make the wrong options as long and as specific as the right one.
3. Add `{ "id": "<id>" }` to `data/exams.json`.
4. Add `exam.json` and every topic file to the `SHELL` list in `sw.js` so they're available offline.
5. Run `npm test`. It validates every bank, checks that each exam has at least 150 questions, that the correct option isn't a length giveaway, and that every data file is precached.

## Deployment

Every push to `main` runs the tests and deploys to GitHub Pages through `.github/workflows/deploy.yml`. The workflow stamps the commit SHA into the service worker cache name, so clients pick up new content.
