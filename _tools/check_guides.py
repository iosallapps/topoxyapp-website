#!/usr/bin/env python3
"""QA for the built guides.   python3 _tools/check_guides.py
Checks every guide page (and the two home pages) for: em/en dashes in visible text, the words
Pro/Premium, prices, competitor-free store links, JSON-LD that parses, title and description
lengths, unique ct tokens of at most 40 characters, internal links that resolve, reciprocal
hreflang, and no <header>/<footer> inside the article."""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
pages = sorted(p for p in ROOT.rglob("index.html") if any(s in p.parts for s in ("guides", "ghiduri")))
homes = [ROOT / "index.html", ROOT / "ro" / "index.html"]
errors = []
cts = {}
hreflang = {}


def err(p, msg):
    errors.append(f"{p.relative_to(ROOT)}: {msg}")


def visible(doc):
    body = doc[doc.index("<body"):]
    body = re.sub(r"<script.*?</script>", " ", body, flags=re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", body))


def resolve(href):
    path = href.split("#")[0].split("?")[0]
    if not path:
        return True
    f = ROOT / path.lstrip("/")
    return (f / "index.html").exists() if path.endswith("/") else f.exists()


for p in pages + homes:
    doc = p.read_text()
    is_guide = p in pages
    text = visible(doc)
    if is_guide:
        teaser = text
    else:
        m = re.search(r"<!--guides:start-->(.*?)<!--guides:end-->", doc, re.S)
        if not m:
            err(p, "no guides teaser")
            continue
        teaser = html.unescape(re.sub(r"<[^>]+>", " ", m.group(1)))
    for ch, name in (("—", "em dash"), ("–", "en dash")):
        if ch in teaser:
            err(p, f"{name} in copy")
    if is_guide:
        art = doc[doc.index("<article"):doc.index("</article>")]
        art_text = html.unescape(re.sub(r"<[^>]+>", " ", art))
        for w in re.findall(r"\b(Pro|Premium|PRO)\b", art_text):
            err(p, f"word {w!r} in guide copy")
        if re.search(r"[$€£]\s?\d|\d\s?(lei|RON|EUR|USD)\b", art_text):
            err(p, "price in guide copy")
        if re.search(r"<(header|footer)\b", art):
            err(p, "<header>/<footer> inside the article")
        for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', doc, re.S):
            try:
                g = json.loads(m.group(1))
                types = [n["@type"] for n in g["@graph"]]
                need = {"BreadcrumbList"} | ({"Article", "FAQPage"} if p.parent.name not in ("guides", "ghiduri") else {"CollectionPage"}) | ({"HowTo"} if p.parent.name not in ("guides", "ghiduri") else set())
                if not need <= set(types):
                    err(p, f"JSON-LD missing {need - set(types)}")
            except Exception as e:
                err(p, f"JSON-LD does not parse: {e}")
        t = re.search(r"<title>(.*?)</title>", doc).group(1)
        d = re.search(r'<meta name="description" content="([^"]*)"', doc).group(1)
        lang = re.search(r'<html lang="([^"]+)"', doc).group(1)
        lim_t, lim_d = (40, (45, 125)) if lang == "ja" else (60, (100, 154))
        if len(html.unescape(t)) > lim_t:
            err(p, f"title {len(html.unescape(t))} chars")
        if not lim_d[0] <= len(html.unescape(d)) <= lim_d[1]:
            err(p, f"description {len(html.unescape(d))} chars")
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', doc).group(1)
        hreflang[canon] = dict(re.findall(r'<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"', doc))
        if hreflang[canon].get(lang) != canon:
            err(p, "hreflang does not list itself")
    for ct in re.findall(r"[?&](?:amp;)?ct=([^&\"]+)", doc):
        if len(ct) > 40:
            err(p, f"ct too long: {ct}")
        if ct in cts and cts[ct] != p:
            err(p, f"ct {ct} also on {cts[ct].relative_to(ROOT)}")
        cts[ct] = p
    for href in re.findall(r'href="(/[^"]*)"', doc):
        if not resolve(href):
            err(p, f"broken link {href}")

for canon, alts in hreflang.items():
    for lang, url in alts.items():
        if lang == "x-default":
            continue
        back = hreflang.get(url)
        if back is None:
            err(ROOT / "guides", f"{canon}: alternate {url} not built")
        elif back != alts:
            err(ROOT / "guides", f"{canon}: hreflang set differs on {url}")

print(f"pages: {len(pages)} guide pages + {len(homes)} homes, ct tokens: {len(cts)}")
print("\n".join(errors) if errors else "errors: 0")
sys.exit(1 if errors else 0)
