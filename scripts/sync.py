"""Keeps the copied parts of the static pages in step.

  python3 scripts/sync.py           write: head, header, footer, CSS and version stamps into every page
  python3 scripts/sync.py --check   only report what is out of step (exit 1); check-indexing.py runs this
  python3 scripts/sync.py --price 1200   new session price in Kč: booking/src/config.php and every page, then the rest

1. Header: partials/header.html into every top-level page that has <header class="header">, with the menu link of
   the page's section marked active (Ceník, Blog, Kvízy).
2. Footer: partials/footer.html into every top-level page.
3. Version stamps: every local .js a page (or rezervace/*.js) links to gets ?v=<first 8 hex of its SHA-256>.
   A changed file gets a new address, so browsers can keep JS for a year (.htaccess) and still never see an
   old copy. Never edit ?v= by hand: run this script after changing a JS file.
4. CSS: all of a page's CSS is the one inline <style id="proposal">, built from partials/theme/ (23 Nov; before,
   css/*.css files overridden by hand-kept inline copies). Inline on purpose: no extra request, nothing
   render-blocking. Every page gets base.css (the homepage home-first.css before it) (+ its base-* part) + core.css + its page part(s) + tail.css + brand.css, see
   theme_for(); edit those files, never the block in a page. A page may not link a stylesheet (check fails).
   Each page gets only the rules that can match it (shake(): comments and rules needing a class or id the page
   and its JS never mention are left out), so a rule may sit in a shared part even if one page uses it.
5. LCP preload: a page with an <img fetchpriority="high"> (not inside <picture>) gets a matching
   <link rel="preload" as="image" data-sync="lcp"> just before its CSS, so the browser starts that image before it
   has read the inline CSS. The homepage keeps its hand-written preload (its portrait is a <picture>).
6. <head>: partials/head.html (favicons, font preloads, the Fraunces @font-face) into every top-level page, just after
   its canonical link (404.html: before its CSS). The homepage skips the @font-face line: its CSS has its own.
   Older copies of those lines and their comments are removed first, wherever they were, and runs of blank lines in
   the <head> become one.
7. The client's cancel page (rezervace/zruseni.html, the block <div class="site-header-host">…<!-- /site-header -->):
   partials/header.html without its skip link and with no menu item active, inside a declarative shadow root together
   with the CSS of cenik.html that can match the header (shake()), :root/html/body turned into :host. The page's own
   CSS and the site's cannot touch each other; rezervace/site-header.js only wires the menu.
8. sitemap.xml: every top-level page with a canonical link and no noindex, in the order already there (new pages
   last). <lastmod> of an article is its article:modified_time; other pages keep theirs, a new page gets today.
   <priority> stays; a new blog-/quiz- page gets 0.7, other new pages 0.5. Never edit sitemap.xml by hand.
9. --price N only: the session price. config.php (what Stripe charges) gets N, and every page and llms.txt has the old
   price replaced in each way it is written ("1 100 Kč", "1&nbsp;100&nbsp;Kč", "1 100–…", "price": "1100").
   check-indexing.py then fails on any Kč amount that is neither the price nor an extra-session price
   (site_facts.EXTRA_PRICES). Bookings already paid keep their own amount (booking/src/mail.php price_kc()).
"""
import hashlib, pathlib, re, sys

import site_facts

root = pathlib.Path(__file__).resolve().parent.parent
CHECK = "--check" in sys.argv[1:]

HEADER_RE = re.compile(r'<header\b[^>]*class="header"[^>]*>[\s\S]*?</header>', re.I)
STYLESHEET_RE = re.compile(r'<link\b[^>]*rel="(?:stylesheet|preload)"[^>]*as="style"|<link\b[^>]*rel="stylesheet"', re.I)
LCP_LINK_RE = re.compile(r'\n[ \t]*<link rel="preload" as="image"[^>]*data-sync="lcp">')
LCP_IMG_RE = re.compile(r'<img\b[^>]*\bfetchpriority="high"[^>]*>')
THEME_RE = re.compile(r'(<style id="proposal">)([\s\S]*?)(</style>)')
FOOTER_RE = re.compile(r'<footer\b[^>]*>[\s\S]*?</footer>', re.I)
# a quoted local path to a .css or .js file, with or without its stamp
ASSET_RE = re.compile(r'(?P<q>["\'])(?P<path>(?:\.\./|/)?(?:[\w-]+/)*[\w.-]+\.(?:css|js))(?:\?v=[\w-]*)?(?P=q)')


def read(p):
    return p.read_text(encoding="utf-8")


def partial(name):
    return read(root / "partials" / name).rstrip("\r\n")


def indented(template, content, start):
    """The partial with every line after the first moved to the indent the old block started at."""
    line_start = content.rfind("\n", 0, start) + 1
    indent = content[line_start:start]
    if indent.strip():
        raise SystemExit(f"block does not start on its own line (at character {start})")
    lines = template.split("\n")
    return "\n".join([lines[0]] + [indent + l if l else "" for l in lines[1:]])


def header_for(name):
    section, current = "", ""
    if name == "cenik.html":
        section, current = "CENIK", "page"
    elif name == "blog.html":
        section, current = "BLOG", "page"
    elif name.startswith("blog-"):
        section, current = "BLOG", "location"
    elif name == "kviz.html":
        section, current = "QUIZ", "page"
    elif name.startswith("quiz-"):
        section, current = "QUIZ", "location"
    out = partial("header.html")
    for s in ("CENIK", "BLOG", "QUIZ"):
        on = s == section
        out = out.replace("{{%s_ACTIVE}}" % s, " active" if on else "")
        out = out.replace("{{%s_CURRENT}}" % s, f' aria-current="{current}"' if on else "")
    if re.search(r"{{[A-Z_]+}}", out):
        raise SystemExit(f"unresolved header placeholder for {name}")
    return out


HEAD_LINE_RE = re.compile(r'^[ \t]*(?:<link rel="(?:icon|apple-touch-icon)"[^>]*>|<link rel="preload"[^>]*as="font"[^>]*>'
                          r"|<style>@font-face\{font-family:'Fraunces'[^<]*</style>"
                          r"|<!-- (?:Favicon|Preload Critical Fonts|Stylesheets) -->)[ \t]*\n", re.M)


def head_parts(name, content):
    """The page with partials/head.html in its <head> (see 6. above)."""
    end = content.index("</head>")
    head, rest = HEAD_LINE_RE.sub("", content[:end]), content[end:]
    lines = partial("head.html").split("\n")
    if name == "index.html":
        lines = [l for l in lines if not l.startswith("<style>@font-face")]
    canon = re.search(r'^([ \t]*)<link rel="canonical"[^>]*>\n', head, re.M)
    if canon:
        at, indent = canon.end(), canon[1]
    else:
        style = re.search(r"^([ \t]*)<style\b", head, re.M)
        if not style:
            raise SystemExit(f"{name}: no canonical link and no <style> to put the head part before")
        at, indent = style.start(), style[1]
    block = "\n" + "".join(f"{indent}{l}\n" for l in lines) + "\n"
    head = re.sub(r"\n(?:[ \t]*\n){2,}", "\n\n", head[:at] + block + head[at:])
    return head + rest


BRAND_STYLE_RE = re.compile(r'\n[ \t]*<style id="brand">[\s\S]*?</style>')
SHADOW_HEADER_RE = re.compile(r'<div class="site-header-host">[\s\S]*?</div><!-- /site-header -->')


def shadow_header():
    """The site header for the client's cancel page (see 7. above)."""
    header = re.sub(r'\n[ \t]*<a class="skip-to-main"[^>]*>[^<]*</a>', "", header_for(""))   # its #main is not there
    words = set(re.findall(r"[\w-]+", header + read(root / "rezervace" / "site-header.js")))
    css = shake(theme_for("cenik.html"), words, ())
    css = re.sub(r":root\b", ":host", css)
    css = re.sub(r"(^|[\s,{}>])(html|body)(?=[\s,{.:\[>])", r"\1:host", css)
    css += "\n:host { display: block; padding: 0 !important; margin: 0 !important; min-height: 0 !important; background: none !important; }"
    return f'<div class="site-header-host"><template shadowrootmode="open"><style>\n{css}\n</style>\n{header}\n</template></div><!-- /site-header -->'


def theme_part(name):
    text = read(root / "partials" / "theme" / f"{name}.css")
    return text[:-1] if text.endswith("\n") else text


def theme_for(name):
    """All CSS of a page, in cascade order: base (+ its base-* part), core, the page's own part(s), tail, brand.
    None = the page has no CSS block (the booking admin pages under rezervace/ carry their own)."""
    if name == "index.html":
        base, own = [], ["home"]
    elif name == "cenik.html":
        base, own = ["base-cenik"], ["cenik"]
    elif name in ("blog.html", "kviz.html"):
        base, own = ["base-blog-list"], ["subpage", "blog-list"]
    elif name.startswith("blog-"):
        base, own = ["base-blog-list", "base-blog-post"], ["subpage", "blog-post"]
    elif name.startswith("quiz-"):
        base, own = ["base-quiz"], ["subpage", "quiz"]
    elif name == "404.html":
        base, own = [], ["subpage", "404"]
    elif name in ("obchodni-podminky.html", "ochrana-osobnich-udaju.html", "rezervace.html"):
        base, own = [], ["subpage", "legal"]
    else:
        return None
    first = ["home-first"] if name == "index.html" else []
    return "\n".join(theme_part(p) for p in [*first, "base", *base, "core", *own, "tail", "brand"])


def block_end(css, i):
    """Index of the '}' closing the block whose '{' is at i (quotes skipped)."""
    depth, quote = 0, None
    while i < len(css):
        c = css[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = None
        elif c in "\"'":
            quote = c
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise SystemExit("unbalanced braces in partials/theme/")


def needs(selector):
    """The classes and ids an element must have for this selector to match (contents of :not(), :is() etc.
    and attribute selectors ignored, so the answer errs towards keeping a rule)."""
    s = selector
    while True:
        n = re.sub(r":[\w-]+\((?:[^()]|\([^()]*\))*\)", "", s)
        if n == s:
            break
        s = n
    s = re.sub(r"\[[^\]]*\]", "", s)
    return re.findall(r"[.#](-?[A-Za-z_][\w-]*)", s)


def shake(css, words, prefixes):
    """The page's CSS without comments and without rules no element of the page can match: a rule stays when one
    of its selectors needs only classes/ids that occur as words in the page or its JS (or start with a class
    prefix the JS builds, like 'in-' + slide). The order of what stays is untouched."""
    css = re.sub(r"/\*[\s\S]*?\*/", "", css)
    has = lambda w: w in words or w.startswith(prefixes)
    out, i = [], 0
    while True:
        j = css.find("{", i)
        if j < 0:
            break
        head = css[i:j].strip()
        e = block_end(css, j)
        if head.startswith(("@media", "@supports")):
            inner = shake(css[j + 1:e], words, prefixes)
            if inner.strip():
                out.append(f"{head} {{\n{inner}\n}}")
        elif head.startswith("@") or any(all(has(w) for w in needs(s)) for s in re.split(r",(?![^()]*\))", head)):
            out.append(f"{head} {css[j:e + 1].strip()}" if not head.startswith("@") else css[i:e + 1].strip())
        i = e + 1
    return "\n".join(out)


def page_words(page, content):
    """Every word of the page outside its CSS block, plus the local JS files it loads."""
    text = THEME_RE.sub("", content)
    for js in re.findall(r'<script\b[^>]*\bsrc="/?([\w/.-]+\.js)', text):
        text += read(page.parent / js)
    prefixes = tuple(re.findall(r"""['"]([a-z][\w-]*-)['"]\s*\+""", text))
    return set(re.findall(r"[\w-]+", text)), prefixes


def lcp_preload(content):
    """Drop the generated preload, then add it again from the page's high-priority image (if any)."""
    content = LCP_LINK_RE.sub("", content)
    m = LCP_IMG_RE.search(content)
    if not m or "<picture" in content[max(0, m.start() - 600):m.start()]:
        return content
    attr = lambda n: (re.search(rf'\s{n}="([^"]*)"', m[0]) or [None, None])[1]
    link = f'<link rel="preload" as="image" href="{attr("src")}"'
    if attr("srcset"):
        link += f' imagesrcset="{attr("srcset")}" imagesizes="{attr("sizes")}"'
    link += ' fetchpriority="high" data-sync="lcp">'
    at = content.index('<style id="proposal">')
    line_start = content.rindex("\n", 0, at)
    indent = content[line_start + 1:at]
    return content[:line_start] + "\n" + indent + link + content[line_start:]


def replace_one(rx, content, template, name, what):
    found = list(rx.finditer(content))
    if len(found) != 1:
        raise SystemExit(f"{name}: expected one {what}, found {len(found)}")
    m = found[0]
    return content[:m.start()] + indented(template, content, m.start()) + content[m.end():]


def stamp(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def stamp_assets(file, content):
    missing = []

    def sub(m):
        rel = m.group("path")
        target = (root / rel.lstrip("/")) if rel.startswith("/") else (file.parent / rel)
        if not target.resolve().is_file():
            missing.append(rel)
            return m.group(0)
        return f'{m["q"]}{rel}?v={stamp(target)}{m["q"]}'

    out = ASSET_RE.sub(sub, content)
    if missing:
        raise SystemExit(f"{file.relative_to(root)}: links to missing files {missing}")
    return out


changed = []


def set_price(new):
    """New session price (whole Kč) into config.php and in place of the old one on every page and in llms.txt."""
    old = site_facts.config_price()
    if new == old:
        print(f"price is already {site_facts.kc(new)} Kč")
        return
    if new <= 0 or new in site_facts.EXTRA_PRICES:
        raise SystemExit(f"--price {new}: not a session price (the extra-session prices are {site_facts.EXTRA_PRICES})")
    cfg = read(site_facts.CONFIG)
    cfg = site_facts.CONFIG_PRICE_RE.sub(lambda m: f"{m[1]}{new * 100}{m[3]}", cfg, count=1)
    cfg = re.sub(r"// [\d ]+ Kč in haléře", f"// {site_facts.kc(new)} Kč in haléře", cfg, count=1)
    site_facts.CONFIG.write_text(cfg, encoding="utf-8", newline="")
    # each mention keeps its own kind of space ("1 100", "1&nbsp;100", "1\u00a0100")
    def written(m):
        sep = re.search(site_facts.SPACE, m[0])
        return site_facts.kc(new).replace(" ", sep[0] if sep else " ")
    for f in site_facts.price_files():
        old_text = read(f)
        text = site_facts.amount_re(old).sub(written, old_text)
        text = text.replace(f'"price": "{old}"', f'"price": "{new}"')
        if text != old_text:
            f.write_text(text, encoding="utf-8", newline="")
            print(f"price {site_facts.kc(old)} -> {site_facts.kc(new)} Kč: {f.relative_to(root)}")
    print("Also: Google Business Profile, Firmy.cz, ZnámýLékař, Terapie.cz, Živéfirmy.cz, Facebook, Instagram (.claude/CLAUDE.md)")


if "--price" in sys.argv[1:]:
    if CHECK:
        raise SystemExit("--price and --check do not go together")
    try:
        set_price(int(sys.argv[sys.argv.index("--price") + 1]))
    except (IndexError, ValueError):
        raise SystemExit("--price takes the new price in whole Kč, e.g. --price 1200")


def save(file, old, new):
    if new != old:
        changed.append(str(file.relative_to(root)))
        if not CHECK:
            file.write_text(new, encoding="utf-8", newline="")


SITE = "https://khgporadenstvi.cz"
URL_RE = re.compile(r"<url>\s*<loc>([^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>\s*<priority>([^<]+)</priority>\s*</url>")


def sitemap(pages):
    """sitemap.xml for the public pages (see 8. above)."""
    import datetime
    path = root / "sitemap.xml"
    old = {loc: (mod, pri) for loc, mod, pri in URL_RE.findall(read(path))}
    public = {}
    for page in pages:
        if page.parent != root:
            continue
        html = read(page)
        canon = re.findall(r'<link rel="canonical" href="([^"]*)"', html)
        if not canon or re.search(r'<meta name="robots" content="[^"]*noindex', html):
            continue
        want = SITE + "/" + ("" if page.name == "index.html" else page.name)
        if canon != [want]:
            raise SystemExit(f"{page.name}: canonical {canon}, expected {want}")
        mod = re.search(r'<meta property="article:modified_time" content="(\d{4}-\d\d-\d\d)', html)
        was = old.get(want)
        public[want] = (mod[1] if mod else was[0] if was else datetime.date.today().isoformat(),
                        was[1] if was else "0.7" if page.name.startswith(("blog-", "quiz-")) else "0.5")
    order = [u for u in old if u in public] + sorted(u for u in public if u not in old)
    body = "".join(f"  <url>\n    <loc>{u}</loc>\n    <lastmod>{public[u][0]}</lastmod>\n    <priority>{public[u][1]}</priority>\n  </url>\n"
                   for u in order)
    return path, '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + "</urlset>\n"


# JS that links to CSS first (rezervace/site-header.js loads the site's stylesheets), so the pages then stamp the
# JS by its final content
for js in sorted((root / "rezervace").glob("*.js")):
    old = read(js)
    save(js, old, stamp_assets(js, old))

pages = sorted(root.glob("*.html")) + sorted((root / "rezervace").glob("*.html"))
for page in pages:
    old = read(page)
    if "\r\n" in old:
        raise SystemExit(f"{page.name}: Windows line endings, convert to LF first")
    new = old
    if page.parent == root:
        if HEADER_RE.search(new):
            new = replace_one(HEADER_RE, new, header_for(page.name), page.name, "header")
        new = replace_one(FOOTER_RE, new, partial("footer.html"), page.name, "footer")
        new = head_parts(page.name, new)
        new = BRAND_STYLE_RE.sub("", new)   # now partials/theme/brand.css
        theme = theme_for(page.name)
        found = len(THEME_RE.findall(new))
        if found != (0 if theme is None else 1):
            raise SystemExit(f"{page.name}: expected {0 if theme is None else 1} theme block, found {found} "
                             "(a new page needs an entry in theme_for())")
        if theme is not None:
            theme = "\n" + shake(theme, *page_words(page, new)) + "\n"
            new = THEME_RE.sub(lambda m: m[1] + theme + m[3], new)
            if page.name != "index.html":
                new = lcp_preload(new)
        if STYLESHEET_RE.search(new):
            raise SystemExit(f"{page.name}: links a stylesheet; all CSS belongs in partials/theme/ (see theme_for())")
    if page.parent != root and SHADOW_HEADER_RE.search(new):
        new = replace_one(SHADOW_HEADER_RE, new, shadow_header(), page.name, "site header")
    new = stamp_assets(page, new)
    save(page, old, new)

map_path, map_new = sitemap(pages)
save(map_path, read(map_path), map_new)

if CHECK:
    if changed:
        print("  FAIL  out of step (run python3 scripts/sync.py): " + ", ".join(changed))
        sys.exit(1)
    print(f"  ok    header, footer, theme and version stamps in step ({len(pages)} pages)")
else:
    print(f"updated {len(changed)} file(s)" + (": " + ", ".join(changed) if changed else ""))
