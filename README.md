# Cert Cram

A small installable PWA for cramming technical certification exams.

1. Pick an exam from the list.
2. Answer questions one by one. The correct answer and an explanation are shown after each one.
3. Questions you miss rotate back in a few questions later.
4. You're done when every question has been answered correctly.

Progress is saved on your device (localStorage), and the app works offline once it has loaded.

## Exams

| Code | Exam | Questions |
|------|------|-----------|
| AI-200 | Microsoft — Developing AI Cloud Solutions on Azure | 72 |
| CKA | CNCF — Certified Kubernetes Administrator | 74 |
| CCAR-F | Anthropic — Claude Certified Architect – Foundations | 97 |

All questions are original practice questions written against the public exam outlines. They are not real exam items.

## Run locally

```sh
npm start          # serves on http://localhost:8080
npm test           # engine tests + question bank validation
```

There's no build step: it's plain HTML, CSS and ES modules.

## Adding an exam

1. Create `data/exams/<id>.json`:

   ```json
   {
     "id": "my-exam",
     "vendor": "Vendor",
     "code": "XYZ-101",
     "name": "Full exam name",
     "description": "One line about what it covers.",
     "questions": [
       {
         "id": "x-001",
         "domain": "Domain name",
         "q": "Question text (use `backticks` for code)",
         "options": ["Correct", "Wrong", "Wrong", "Wrong"],
         "answer": [0],
         "explanation": "Why the answer is correct."
       }
     ]
   }
   ```

   `answer` holds the indexes of the correct options. Put two or more indexes there for a "select N" question. Options are shuffled when shown.
2. Add `{ "file": "<id>.json" }` to `data/exams.json`.
3. Add the file to the `SHELL` list in `sw.js` so it's available offline.
4. Run `npm test`. It validates every bank.

## Deployment

Every push to `main` runs the tests and deploys to GitHub Pages through `.github/workflows/deploy.yml`. The workflow stamps the commit SHA into the service worker cache name, so clients pick up new content.
