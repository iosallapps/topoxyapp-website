#!/usr/bin/env python3
"""Bake the Romanian text of a data-en/data-ro site into real /ro/ pages.

Sites like topoxyapp.com keep both languages in one HTML file and swap text in
JavaScript. Google indexes the server HTML, so Romanian never gets indexed.
This writes ro/<page>.html for every top-level page with every data-ro value
baked in, and fixes both languages' heads:
  - <html lang> + data-lang-fixed, canonical, og:url, og:locale (swapped)
  - hreflang en / ro / x-default pointing at the real URLs (EN and RO pages)
  - relative asset URLs in RO pages get "../"; page links stay relative so they
    point to the RO sibling; href="/" becomes "/ro/"
Also: <meta data-ro="..."> gets its content replaced; a FAQPage JSON-LD is built
from the visible <details><summary> FAQ of each language; sitemap.xml is rewritten
with every EN + RO URL and hreflang alternates (--no-sitemap to skip).
Run again after every edit of the EN pages (it overwrites ro/).

    python3 ro_static.py <site_dir> [--base https://example.com] [--skip 404.html]

Site copy for topoxyapp.com (from visto-apps/.work/kit), safe to run plain:
  - search-console verification files (google<hex>.html) are never copied to ro/ or listed
  - App Store campaign tokens get their RO form on RO pages (ct=home-en-hero -> home-ro-hero)
  - a page whose EN and RO output did not change keeps its sitemap lastmod

The site's JS must respect <html data-lang-fixed>: use that language, make the
language button go to the <link rel=alternate hreflang=..> URL of the other
language, and send ?lang=ro on an EN page to its RO URL.
"""
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Scan(HTMLParser):
    """Records, for every element carrying data-ro, where its inner HTML starts
    and ends in the source, plus whether it has element children."""

    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.text = text
        self.lines = [0]
        for m in re.finditer("\n", text):
            self.lines.append(m.end())
        self.stack = []
        self.found = []

    def off(self):
        ln, col = self.getpos()
        return self.lines[ln - 1] + col

    def handle_starttag(self, tag, attrs):
        start = self.off()
        end_of_tag = start + len(self.get_starttag_text())
        a = dict(attrs)
        if self.stack:
            self.stack[-1]["kids"] += 1
        if tag in VOID:
            if "data-ro" in a:
                self.found.append({"tag": tag, "a": a, "start": start, "tag_end": end_of_tag, "inner": None})
            return
        self.stack.append({"tag": tag, "a": a, "start": start, "tag_end": end_of_tag, "kids": 0})

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        pos = self.off()
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]["tag"] == tag:
                el = self.stack[i]
                del self.stack[i:]
                if "data-ro" in el["a"]:
                    el["inner"] = (el["tag_end"], pos)
                    self.found.append(el)
                return


def unescape_attr(v):
    # HTMLParser already unescapes attribute values; nothing to do.
    return v


def bake(text):
    sc = Scan(text)
    sc.feed(text)
    reps = []
    for el in sc.found:
        ro = el["a"]["data-ro"]
        if el["inner"] is None:  # void element: img alt, meta content
            if el["tag"] == "meta":
                tag = text[el["start"]:el["tag_end"]]
                new = re.sub(r'content="[^"]*"', 'content="' + ro.replace('"', "&quot;") + '"', tag, count=1)
                reps.append((el["start"], el["tag_end"], new))
            elif el["tag"] == "img":
                tag = text[el["start"]:el["tag_end"]]
                new = re.sub(r'\salt="[^"]*"', "", tag)
                new = new.replace("<img", f'<img alt="{ro.replace(chr(34), "&quot;")}"', 1)
                reps.append((el["start"], el["tag_end"], new))
            continue
        if el["kids"] and "<" not in ro:
            continue  # same rule as the site JS: plain text never replaces markup
        reps.append((el["inner"][0], el["inner"][1], ro))
    # drop replacements nested inside another replacement
    reps.sort(key=lambda r: (r[0], -r[1]))
    kept = []
    for r in reps:
        if kept and r[0] >= kept[-1][0] and r[1] <= kept[-1][1] and r is not kept[-1]:
            continue
        kept.append(r)
    for s, e, new in sorted(kept, key=lambda r: r[0], reverse=True):
        text = text[:s] + new + text[e:]
    return text


def page_url(base, name, lang):
    path = "" if name == "index.html" else name
    return f"{base}/{'ro/' if lang == 'ro' else ''}{path}"


def fix_head(text, base, name, lang):
    en, ro = page_url(base, name, "en"), page_url(base, name, "ro")
    me = ro if lang == "ro" else en
    text = re.sub(r"<html[^>]*>", f'<html lang="{lang}" data-lang-fixed="{lang}">', text, count=1)
    text = re.sub(r'\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">', "", text)
    text = re.sub(r'<link rel="canonical" href="[^"]*">',
                  f'<link rel="canonical" href="{me}">\n    <link rel="alternate" hreflang="en" href="{en}">\n'
                  f'    <link rel="alternate" hreflang="ro" href="{ro}">\n    <link rel="alternate" hreflang="x-default" href="{en}">',
                  text, count=1)
    text = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{me}">', text, count=1)
    if lang == "ro":
        text = text.replace('<meta property="og:locale" content="en_GB">', "@@OGL@@")
        text = text.replace('<meta property="og:locale:alternate" content="ro_RO">', '<meta property="og:locale:alternate" content="en_GB">')
        text = text.replace("@@OGL@@", '<meta property="og:locale" content="ro_RO">')
    return text


def relink_ro(text):
    def fix(m):
        attr, q, url = m.group(1), m.group(2), m.group(3)
        if url == "/":
            return f"{attr}={q}/ro/{q}"
        if re.match(r"^(https?:|mailto:|tel:|#|/|data:|\?|javascript:)", url) or url.endswith(".html") or ".html#" in url or ".html?" in url:
            return m.group(0)
        return f"{attr}={q}../{url}{q}"
    return re.sub(r'\b(src|href|srcset|data-src)=(["\'])([^"\']*)\2', fix, text)


def faq_jsonld(text):
    """FAQPage built from the visible <details><summary>Q</summary><p>A</p> items."""
    import html as h, json
    items = re.findall(r'(?s)<details[^>]*>\s*<summary[^>]*>(.*?)</summary>(.*?)</details>', text)
    if not items:
        return text
    def plain(x):
        return re.sub(r"\s+", " ", h.unescape(re.sub(r"<[^>]+>", " ", x))).strip()
    data = {"@context": "https://schema.org", "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": plain(q),
                            "acceptedAnswer": {"@type": "Answer", "text": plain(a)}} for q, a in items]}
    block = '<script type="application/ld+json" data-gen="faq">' + json.dumps(data, ensure_ascii=False) + "</script>"
    text = re.sub(r'\s*<script type="application/ld\+json" data-gen="faq">.*?</script>', "", text, flags=re.S)
    return text.replace("</head>", "    " + block + "\n</head>", 1)


VERIFICATION = re.compile(r"^google[0-9a-f]+\.html$")
CT = re.compile(r"([?&](?:amp;)?ct=)([^&\"\s<]+)")


def ro_campaign(text):
    """The RO page's store links count as RO installs: every `en` part of a ct token becomes `ro`."""
    return CT.sub(lambda m: m.group(1) + "-".join("ro" if s == "en" else s for s in m.group(2).split("-")), text)


def old_lastmods(site):
    f = site / "sitemap.xml"
    if not f.exists():
        return {}
    return dict(re.findall(r"<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>", f.read_text()))


def sitemap(site, base, pages, today, unchanged=()):
    rows = []
    old = old_lastmods(site)
    for name in pages:
        en, ro = page_url(base, name, "en"), page_url(base, name, "ro")
        alts = (f'    <xhtml:link rel="alternate" hreflang="en" href="{en}"/>\n'
                f'    <xhtml:link rel="alternate" hreflang="ro" href="{ro}"/>\n'
                f'    <xhtml:link rel="alternate" hreflang="x-default" href="{en}"/>\n')
        for loc in (en, ro):
            day = old.get(loc, today) if name in unchanged else today
            rows.append(f"  <url>\n    <loc>{loc}</loc>\n    <lastmod>{day}</lastmod>\n{alts}  </url>")
    (site / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + "\n".join(rows) + "\n</urlset>\n")


def main():
    site = Path(sys.argv[1]).expanduser()
    args = sys.argv[2:]
    base = "https://" + (site / "CNAME").read_text().strip()
    skip = {"404.html"}
    if "--base" in args:
        base = args[args.index("--base") + 1].rstrip("/")
    if "--skip" in args:
        skip.add(args[args.index("--skip") + 1])
    (site / "ro").mkdir(exist_ok=True)
    done, unchanged = [], set()
    for page in sorted(site.glob("*.html")):
        if page.name in skip or VERIFICATION.match(page.name):
            continue
        before = page.read_text()
        en = faq_jsonld(fix_head(before, base, page.name, "en"))
        page.write_text(en)
        ro = ro_campaign(relink_ro(faq_jsonld(fix_head(bake(en), base, page.name, "ro"))))
        ro_file = site / "ro" / page.name
        if en == before and ro_file.exists() and ro_file.read_text() == ro:
            unchanged.add(page.name)
        ro_file.write_text(ro)
        print("wrote", f"ro/{page.name}")
        done.append(page.name)
    if "--no-sitemap" not in args:
        import datetime
        sitemap(site, base, done, datetime.date.today().isoformat(), unchanged)
        print("wrote sitemap.xml")


if __name__ == "__main__":
    main()
