#!/usr/bin/env python3
"""Keep the publications list in sync with Google Scholar and render it.

The list lives in data/publications/publications.json. Entries there are the
source of truth: hand-added links (free PDFs, arXiv, DOIs) and wording are
never overwritten. Two sources are checked:
  * Google Scholar: adds papers not in the list yet and refreshes citation
    counts. Google often blocks automated requests, so it can fail.
  * arXiv (backup): adds new preprints where "Vivek Bhavsar" is an author,
    with their free PDF links. arXiv's API is public and meant for scripts.
The run fails only if both sources fail. Papers with no free PDF are listed
in .github/missing-links.md, and the workflow tells you about new ones in a GitHub
issue so you can send the missing PDF or link.

Usage:
  python scripts/update_publications.py            # fetch Scholar, then render
  python scripts/update_publications.py --no-fetch # render only (offline)

Rendering rewrites the blocks between the PUBLICATIONS markers in
publications.html (full list) and index.html (featured papers).
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "publications" / "publications.json"
PUB_PAGE = ROOT / "publications.html"
HOME_PAGE = ROOT / "index.html"
SELF_NAMES = ("V. Bhavsar", "V. N. Bhavsar", "V Bhavsar", "VN Bhavsar", "Vivek Bhavsar")

TYPE_LABELS = {
    "journal": "Journal article",
    "preprint": "Preprint",
    "thesis": "Thesis",
    "abstract": "Conference",
    "manuscript": "Manuscript",
    "convened": "Session convened",
}
TYPE_ORDER = ["journal", "preprint", "manuscript", "thesis", "abstract", "convened"]
FILTER_LABELS = {
    "journal": "Journal articles",
    "preprint": "Preprints",
    "thesis": "Theses",
    "abstract": "Conference",
    "manuscript": "Manuscripts",
}
LINK_LABELS = [
    ("pdf", "Free PDF"),
    ("doi", "Publisher"),
    ("arxiv", "arXiv"),
    ("preprint", "Preprint"),
    ("code", "Code"),
    ("slides", "Slides"),
    ("poster", "Poster"),
    ("abstract", "Abstract"),
    ("scholar", "Scholar"),
]


# --------------------------------------------------------------------------
# Google Scholar
# --------------------------------------------------------------------------
def norm(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", title.lower())


def guess_type(venue: str) -> str:
    v = venue.lower()
    if "arxiv" in v or "preprint" in v or "essoar" in v or "open archive" in v:
        return "preprint"
    if "abstract" in v or "meeting" in v or "conference" in v or "proceedings" in v:
        return "abstract"
    if "university" in v or "thesis" in v or "dissertation" in v:
        return "thesis"
    return "journal"


def fetch_scholar(user: str) -> list[dict]:
    """Return [{title, authors, venue, year, cites, scholar}] from the public profile."""
    from bs4 import BeautifulSoup  # installed in the GitHub Action

    url = (
        "https://scholar.google.com/citations?hl=en&user="
        f"{user}&view_op=list_works&sortby=pubdate&cstart=0&pagesize=100"
    )
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
            ),
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    last_err = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                page = resp.read().decode("utf-8", "replace")
            break
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(10 * (attempt + 1))
    else:
        raise RuntimeError(f"Google Scholar request failed: {last_err}")

    soup = BeautifulSoup(page, "html.parser")
    rows = soup.select("tr.gsc_a_tr")
    if not rows:
        raise RuntimeError(
            "Google Scholar returned no publication rows (likely a CAPTCHA "
            "or block). The list was left unchanged."
        )
    out = []
    for row in rows:
        a = row.select_one("a.gsc_a_at")
        grays = row.select("div.gs_gray")
        year = row.select_one("span.gsc_a_h")
        cites = row.select_one("a.gsc_a_ac")
        if not a:
            continue
        venue = grays[1].get_text(" ", strip=True) if len(grays) > 1 else ""
        venue = re.sub(r",?\s*\d{4}$", "", venue).strip()
        out.append(
            {
                "title": a.get_text(" ", strip=True),
                "authors": grays[0].get_text(" ", strip=True) if grays else "",
                "venue": venue,
                "year": int(year.get_text(strip=True)) if year and year.get_text(strip=True).isdigit() else None,
                "cites": int(cites.get_text(strip=True)) if cites and cites.get_text(strip=True).isdigit() else 0,
                "scholar": "https://scholar.google.com" + a["href"] if a.get("href") else "",
            }
        )
    return out


ARXIV_AUTHOR = "Vivek Bhavsar"


def initials(name: str) -> str:
    parts = name.replace(".", " ").split()
    if len(parts) < 2:
        return name
    return " ".join(p[0] + "." for p in parts[:-1]) + " " + parts[-1]


def parse_arxiv(feed: str) -> list[dict]:
    import xml.etree.ElementTree as ET

    ns = {"a": "http://www.w3.org/2005/Atom"}
    root = ET.fromstring(feed)
    out = []
    for e in root.findall("a:entry", ns):
        names = [n.text.strip() for n in e.findall("a:author/a:name", ns) if n.text]
        if not any(n.lower() == ARXIV_AUTHOR.lower() for n in names):
            continue  # someone else with a similar name
        m = re.search(r"arxiv\.org/abs/(.+?)(v\d+)?$", (e.findtext("a:id", "", ns) or "").strip())
        if not m:
            continue
        aid = m.group(1)
        title = re.sub(r"\s+", " ", e.findtext("a:title", "", ns)).strip()
        year = (e.findtext("a:published", "", ns) or "")[:4]
        out.append(
            {
                "title": title,
                "authors": ", ".join(initials(n) for n in names),
                "venue": f"arXiv preprint arXiv:{aid}",
                "year": int(year) if year.isdigit() else None,
                "cites": 0,
                "scholar": "",
                "links": {
                    "arxiv": f"https://arxiv.org/abs/{aid}",
                    "pdf": f"https://arxiv.org/pdf/{aid}",
                },
                "arxiv_id": aid,
            }
        )
    return out


def fetch_arxiv() -> list[dict]:
    url = (
        "https://export.arxiv.org/api/query?search_query=au:%22Vivek+Bhavsar%22"
        "&start=0&max_results=100&sortBy=submittedDate&sortOrder=descending"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "personal-website-publications-sync"})
    last_err = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return parse_arxiv(resp.read().decode("utf-8", "replace"))
        except Exception as err:  # noqa: BLE001
            last_err = err
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"arXiv request failed: {last_err}")


def merge(data: dict, scholar: list[dict]) -> list[str]:
    pubs = data["publications"]
    by_title = {norm(p["title"]): p for p in pubs}
    added = []
    for s in scholar:
        key = norm(s["title"])
        match = by_title.get(key)
        if match is None and s.get("arxiv_id"):
            for p in pubs:
                if s["arxiv_id"] in json.dumps(p.get("links", {})):
                    match = p
                    break
        if match is None:
            # loose match: one title contains the other (Scholar sometimes trims)
            for k, p in by_title.items():
                if len(key) > 30 and (key in k or k in key):
                    match = p
                    break
        if match is not None:
            if s["cites"]:
                match["cites"] = s["cites"]
            match.setdefault("links", {})
            if s["scholar"] and "scholar" not in match["links"]:
                match["links"]["scholar"] = s["scholar"]
            for k, v in (s.get("links") or {}).items():
                match["links"].setdefault(k, v)  # fill gaps only, never overwrite
            continue
        entry = {
            "title": s["title"],
            "authors": s["authors"],
            "venue": s["venue"],
            "year": s["year"],
            "type": guess_type(s["venue"]),
            "links": dict(s.get("links") or {}),
            "source": "arxiv" if s.get("arxiv_id") else "scholar",
        }
        if s["scholar"]:
            entry["links"]["scholar"] = s["scholar"]
        if s["cites"]:
            entry["cites"] = s["cites"]
        pubs.append(entry)
        by_title[key] = entry
        added.append(s["title"])
    return added


# --------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------
def esc(s) -> str:
    return html.escape(str(s), quote=True)


def fmt_authors(authors: str) -> str:
    out = esc(authors)
    for name in sorted(SELF_NAMES, key=len, reverse=True):
        n = esc(name)
        if n in out:
            return out.replace(n, f"<strong>{n}</strong>", 1)
    return out


def sort_key(p: dict):
    return (-(p.get("year") or 0), TYPE_ORDER.index(p.get("type", "journal")) if p.get("type") in TYPE_ORDER else 9)


def render_links(p: dict) -> str:
    links = p.get("links") or {}
    parts = []
    for key, label in LINK_LABELS:
        href = links.get(key)
        if not href:
            continue
        cls = "pub-link pub-link-primary" if key == "pdf" else "pub-link"
        ext = href.startswith("http")
        attrs = ' target="_blank" rel="noopener"' if ext else ""
        parts.append(f'<a class="{cls}" href="{esc(href)}"{attrs}>{label} <span aria-hidden="true">↗</span></a>')
    if p.get("cites"):
        n = p["cites"]
        parts.append(f'<span class="pub-cites">Cited by {n}</span>')
    if not parts:
        return ""
    return f'<div class="pub-links">{"".join(parts)}</div>'


def render_item(p: dict, show_year: bool = True) -> str:
    t = p.get("type", "journal")
    note = f'<p class="pub-note">{esc(p["note"])}</p>' if p.get("note") else ""
    year = esc(p.get("year") or "")
    return (
        f'<article class="pub" data-type="{esc(t)}">\n'
        f'  <div class="pub-meta"><span class="pub-year">{year if show_year else ""}</span>'
        f'<span class="pub-type pub-type-{esc(t)}">{esc(TYPE_LABELS.get(t, t))}</span></div>\n'
        f'  <div class="pub-body">\n'
        f'    <h3 class="pub-title">{esc(p["title"])}</h3>\n'
        f'    <p class="pub-authors">{fmt_authors(p.get("authors", ""))}</p>\n'
        f'    <p class="pub-venue">{esc(p.get("venue", ""))}</p>\n'
        f'    {note}{render_links(p)}\n'
        f'  </div>\n'
        f'</article>'
    )


SERVICE_TYPES = {"convened"}


def render_service(data: dict) -> str:
    items = sorted((p for p in data["publications"] if p.get("type") in SERVICE_TYPES), key=sort_key)
    if not items:
        return ""
    return (
        '<section class="pub-service" aria-labelledby="convened-heading">\n'
        '<h2 id="convened-heading">Sessions convened</h2>\n'
        '<p class="lead">Conference sessions I helped organize and chair.</p>\n'
        '<div class="pub-list">\n' + "\n".join(render_item(p) for p in items) + "\n</div>\n</section>"
    )


def render_full(data: dict) -> str:
    pubs = sorted((p for p in data["publications"] if p.get("type") not in SERVICE_TYPES), key=sort_key)
    counts = {t: sum(1 for p in pubs if p.get("type") == t) for t in TYPE_ORDER}
    cites = sum(p.get("cites", 0) for p in pubs)

    stats = [f'<div><dt>Publications</dt><dd>{len(pubs)}</dd></div>']
    stats.append(f'<div><dt>Journal articles</dt><dd>{counts["journal"]}</dd></div>')
    stats.append(f'<div><dt>Preprints</dt><dd>{counts["preprint"]}</dd></div>')
    if cites:
        stats.append(f'<div><dt>Citations</dt><dd>{cites}</dd></div>')
    filters = ['<button type="button" class="pub-filter active" data-filter="all" aria-pressed="true">All</button>']
    for t in TYPE_ORDER:
        if counts[t]:
            filters.append(
                f'<button type="button" class="pub-filter" data-filter="{t}" aria-pressed="false">'
                f'{FILTER_LABELS[t]} <span>{counts[t]}</span></button>'
            )

    items = []
    for p in pubs:
        items.append(render_item(p))

    updated = esc(data.get("updated", ""))
    return (
        f'<dl class="pub-stats" aria-label="Publication summary">{"".join(stats)}</dl>\n'
        f'<div class="pub-filters" role="group" aria-label="Filter publications">{"".join(filters)}</div>\n'
        f'<div class="pub-list" id="pub-list">\n' + "\n".join(items) + "\n</div>\n"
        + render_service(data) + "\n"
        f'<p class="pub-updated">Checked against Google Scholar and arXiv every week. Last change: {updated}.</p>'
    )


def render_featured(data: dict) -> str:
    pubs = [p for p in data["publications"] if p.get("featured")]
    pubs = sorted(pubs, key=sort_key)[:3]
    return "\n".join(render_item(p) for p in pubs)


def replace_block(path: Path, name: str, content: str) -> None:
    text = path.read_text(encoding="utf-8")
    pattern = re.compile(
        rf"(<!-- {name}:START -->)(.*?)(\s*<!-- {name}:END -->)", re.S
    )
    if not pattern.search(text):
        raise SystemExit(f"Markers for {name} not found in {path.name}")
    text = pattern.sub(lambda m: m.group(1) + "\n" + content + m.group(3), text, count=1)
    path.write_text(text, encoding="utf-8")


MISSING = ROOT / ".github" / "missing-links.md"  # not served on the site


def write_missing(data: dict, added: list[str]) -> list[str]:
    """List papers with no free PDF. Returns the titles of newly added ones."""
    missing = [p for p in sorted(data["publications"], key=sort_key) if p.get("type") not in SERVICE_TYPES and not any((p.get("links") or {}).get(k) for k in ("pdf", "preprint", "arxiv"))]
    lines = [
        "These papers on the website have no free PDF or preprint link yet.",
        "If you have a version you're allowed to share, add it under `links`",
        "in `data/publications/publications.json` (or send it to Claude).",
        "",
    ]
    for p in missing:
        tag = " **(new)**" if p["title"] in added else ""
        lines.append(f"- {p['title']} ({p.get('venue', '')}, {p.get('year', '')}){tag}")
    MISSING.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return [p["title"] for p in missing if p["title"] in added]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-fetch", action="store_true", help="render only, skip online sources")
    args = ap.parse_args()

    data = json.loads(DATA.read_text(encoding="utf-8"))
    before = json.dumps(data["publications"], sort_keys=True)
    added: list[str] = []
    failures = 0
    if not args.no_fetch:
        sources = (
            ("Google Scholar", lambda: fetch_scholar(data["scholar_user"])),
            ("arXiv", fetch_arxiv),
        )
        for name, fetch in sources:
            try:
                items = fetch()
                new = merge(data, items)
                added += new
                print(f"{name}: {len(items)} items, {len(new)} new")
                for t in new:
                    print(f"  + {t}")
            except Exception as err:  # noqa: BLE001
                failures += 1
                print(f"::warning::{name}: {err}")
    if json.dumps(data["publications"], sort_keys=True) != before:
        data["updated"] = dt.date.today().isoformat()

    DATA.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    replace_block(PUB_PAGE, "PUBLICATIONS", render_full(data))
    replace_block(HOME_PAGE, "FEATURED-PUBLICATIONS", render_featured(data))
    new_missing = write_missing(data, added)

    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"new_missing={len(new_missing)}\n")
    return 1 if failures == 2 else 0


if __name__ == "__main__":
    sys.exit(main())
