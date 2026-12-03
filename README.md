# NYE Drink List

Guests pick their New Year's Eve drinks. Answers are saved in a Google Sheet; the page is served by GitHub Pages.

```
nye-drinks/
├── index.html            the whole page (HTML, CSS, JS)
└── apps-script/Code.gs   Google Apps Script web app that reads/writes the Sheet
```

| Piece | Where | Cost |
|---|---|---|
| Page | GitHub Pages | free |
| Storage | Google Sheet, tab `Answers` (created on first save) | free |
| API | Apps Script web app, runs as the Sheet owner | free |

## Setup

1. Open the Sheet → Extensions → Apps Script, replace `Code.gs` with `apps-script/Code.gs`, save.
2. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. Copy the `/exec` URL.
3. Put that URL in `SCRIPT_URL` at the top of the script in `index.html`.
4. Enable GitHub Pages from `main`, folder `/`.

After changing `Code.gs`, use Deploy → Manage deployments → edit → New version, so the URL stays the same.

## Notes

- Anyone can edit an answer: typing an existing name in My drinks, or Edit on a card, loads it into the form. Saving under an existing name updates that answer instead of adding a duplicate.
- The host removes answers by deleting rows in the Sheet.
- The answers are public to anyone with the page URL.
