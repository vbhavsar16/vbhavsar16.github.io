# Content Guide

This site uses simple multi-page tabs:
- `index.html` (Home)
- `about.html`
- `projects.html`
- `notes.html`
- `adventures.html`
- `CV.html` (Résumé)

## 1) Professional photo
- Replace `data/photos/professional/main.jpg` to update the homepage portrait.

## 2) Notes content (topic tabs + readable markdown)
- Note index file: `data/notes/notes.json`
- Note markdown files: `data/notes/*.md`

### notes.json format
Each note item should include:
- `title` (string)
- `date` (`YYYY-MM-DD`)
- `topic` (string, used as topic tab)
- `tags` (array of strings)
- `summary` (short card/list summary)
- `file` (relative path to markdown file)

Example:
```json
{
  "title": "Transformer Attention Basics",
  "date": "2026-01-03",
  "topic": "LLMs",
  "tags": ["Transformers", "Attention"],
  "summary": "A concise mental model of Q/K/V attention and scaling.",
  "file": "data/notes/transformer-attention-basics.md"
}
```

## 3) Adventure photos
- Add photos in: `data/adventures/photos/`
- Register items in: `data/adventures/adventures.json`

### adventures.json format
Each item:
- `title`
- `date` (`YYYY-MM-DD`)
- `location`
- `caption`
- `image` (optional relative path to a photo)

## 4) Résumé and contact links
- Replace `CV.pdf` and update the date and download filename in `CV.html`.
- Update the contact links in `index.html`.

## 5) Publications
- The list lives in `data/publications/publications.json`; `publications.html` and the "Selected papers" block on the home page are built from it.
- Every Monday a GitHub Action (`.github/workflows/update-publications.yml`) checks Google Scholar (new papers, citation counts) and arXiv as a backup (new preprints with their free PDFs). You can also run it any time from the repo's **Actions** tab ("Update publications" → "Run workflow").
- When a newly found paper has no free PDF, the Action opens a GitHub issue called "Publications missing a free PDF", so GitHub emails you. The full list of papers without a PDF is in `.github/missing-links.md`.
- Your own edits in the JSON are never overwritten. To add a free PDF or arXiv link, add it under `links` (`pdf`, `doi`, `arxiv`, `preprint`, `code`, `slides`, `poster`, `abstract`). A local PDF goes in the repo root and is linked by file name.
- Set `"featured": true` on up to three papers to show them on the home page.
- To rebuild the pages by hand after editing the JSON: `python scripts/update_publications.py --no-fetch`.
- If Google Scholar blocks the check, arXiv still runs. The Action only fails (and GitHub emails you) if both are unreachable; the site then stays as it was.
