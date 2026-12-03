"""Check that every public page stays indexable. See .claude/CLAUDE.md (section 1).

  python3 scripts/check-indexing.py          the files in this checkout (run before pushing to main)
  python3 scripts/check-indexing.py --live   the same pages on https://khgporadenstvi.cz (run after the deploy)

Exit code 0 = all passed. Public pages = every URL in sitemap.xml (404.html is meant to be noindex and is not listed).
"""
import pathlib, re, subprocess, sys, urllib.error, urllib.request

import site_facts

SITE = "https://khgporadenstvi.cz"
root = pathlib.Path(__file__).resolve().parent.parent
failed = False


def bad(msg):
    global failed
    failed = True
    print(f"  FAIL  {msg}")


def ok(msg):
    print(f"  ok    {msg}")


def check_html(label, html, expected_canonical):
    before = failed
    if re.search(r'<meta[^>]+name="(?:robots|googlebot)"[^>]*content="[^"]*(?:noindex|nofollow|none)', html, re.I):
        bad(f"{label}: robots meta says noindex/nofollow")
    if re.search(r"<base\b", html, re.I):
        bad(f"{label}: has a <base> tag (lab only)")
    if "ui-lab" in html:
        bad(f"{label}: still points into ui-lab/")
    canon = re.findall(r'<link rel="canonical" href="([^"]*)"', html)
    if canon != [expected_canonical]:
        bad(f"{label}: canonical {canon or 'missing'}, expected {expected_canonical}")
    if failed == before:
        ok(label)


IMG_RE = re.compile(r"<img\b[^>]*>", re.I)


def attr(tag, name):
    m = re.search(rf'\s{name}="([^"]*)"', tag)
    return m[1] if m else None


def meta(html, key, value):
    m = re.search(rf'<meta {key}="{re.escape(value)}" content="([^"]*)"', html)
    return m[1].strip() if m else ""


def local_file(src, page):
    """The file a local src points to, or None for an outside address or a data: URL."""
    if re.match(r"^(?:[a-z]+:|//)", src):
        return None
    path = src.split("?")[0].split("#")[0]
    return (root / path.lstrip("/")) if path.startswith("/") else (page.parent / path)


def check_pages(public):
    """Every page: its images (size, priority, file there). Public pages also: description and Open Graph."""
    pages = sorted(root.glob("*.html")) + sorted((root / "rezervace").glob("*.html"))
    problems = 0
    for page in pages:
        name = str(page.relative_to(root))
        html = page.read_text(encoding="utf-8")
        imgs = IMG_RE.findall(html)
        for tag in imgs:
            src = attr(tag, "src") or ""
            if src and not (attr(tag, "width") and attr(tag, "height")):   # no src: JS fills it (the lightbox)
                problems += 1; bad(f"{name}: <img src=\"{src}\"> without width/height (layout shift)")
            if attr(tag, "fetchpriority") == "high" and attr(tag, "loading") == "lazy":
                problems += 1; bad(f"{name}: <img src=\"{src}\"> is the high-priority image but lazy")
            for s in [src] + [c.strip().split(" ")[0] for c in (attr(tag, "srcset") or "").split(",") if c.strip()]:
                f = local_file(s, page) if s else None
                if f is not None and not f.is_file():
                    problems += 1; bad(f"{name}: image {s} missing")
        if sum(attr(tag, "fetchpriority") == "high" for tag in imgs) > 1:
            problems += 1; bad(f"{name}: more than one image with fetchpriority=\"high\"")
        if name in public:
            canon = re.findall(r'<link rel="canonical" href="([^"]*)"', html)
            for key, value in (("name", "description"), ("property", "og:title"), ("property", "og:description"), ("property", "og:image")):
                if not meta(html, key, value):
                    problems += 1; bad(f"{name}: no {value}")
            if canon and meta(html, "property", "og:url") != canon[0]:
                problems += 1; bad(f"{name}: og:url is not the canonical URL")
            og_image = meta(html, "property", "og:image")
            if og_image.startswith(SITE + "/") and not (root / og_image[len(SITE) + 1:]).is_file():
                problems += 1; bad(f"{name}: og:image {og_image} missing")
    if not problems:
        ok(f"images and meta tags ({len(pages)} pages: img width/height, priority, files; description, Open Graph)")


def check_facts():
    """The session price and the address: the same everywhere as in their source (scripts/site_facts.py)."""
    price, problems = site_facts.config_price(), 0
    known = {price, *site_facts.EXTRA_PRICES}
    for f in site_facts.price_files():
        wrong = sorted({a for a in site_facts.amounts(f.read_text(encoding="utf-8")) if a not in known})
        if wrong:
            problems += 1
            bad(f"{f.relative_to(root)}: amounts {', '.join(site_facts.kc(a) + ' Kč' for a in wrong)} are neither the price "
                f"in config.php ({site_facts.kc(price)} Kč) nor an extra-session price (python3 scripts/sync.py --price N)")
    if not problems:
        ok(f"price {site_facts.kc(price)} Kč (config.php) is the only session price on the pages")
    problems = 0
    for rel in site_facts.ADDRESS_FILES:
        text = (root / rel).read_text(encoding="utf-8")
        if site_facts.STREET not in text:
            problems += 1; bad(f"{rel}: does not name {site_facts.STREET}")
    for f in [*site_facts.price_files(), root / "partials" / "footer.html", root / "booking" / "src" / "mail.php"]:
        for m in site_facts.ANY_STREET_RE.findall(f.read_text(encoding="utf-8")):
            if m.replace("&nbsp;", " ").replace("\u00a0", " ") != site_facts.STREET:
                problems += 1; bad(f"{f.relative_to(root)}: names another address, {m}")
    home = (root / "index.html").read_text(encoding="utf-8")
    for key, want in (("streetAddress", site_facts.STREET), ("postalCode", site_facts.POSTCODE), ("addressLocality", site_facts.CITY)):
        if f'"{key}": "{want}"' not in home:
            problems += 1; bad(f"index.html: schema {key} is not {want}")
    if not problems:
        ok(f"address {site_facts.STREET}, {site_facts.POSTCODE} {site_facts.CITY} the same everywhere")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "khg-indexing-check"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, dict(r.headers), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), ""


urls = re.findall(r"<loc>([^<]+)</loc>", (root / "sitemap.xml").read_text(encoding="utf-8"))
if not urls:
    sys.exit("no <loc> in sitemap.xml")

if "--live" not in sys.argv:
    print("Local files")
    for u in urls:
        f = u[len(SITE) + 1:] or "index.html"
        p = root / f
        if not p.is_file():
            bad(f"{f}: in sitemap but missing")
            continue
        check_html(f, p.read_text(encoding="utf-8"), u)
    hits = [str(p.relative_to(root)) for p in [*root.glob("partials/theme/*.css"), *root.glob("js/*.js")] if "ui-lab" in p.read_text(encoding="utf-8")]
    bad(f"ui-lab referenced in {hits}") if hits else ok("partials/theme/ and js/ free of ui-lab")
    robots = (root / "robots.txt").read_text(encoding="utf-8")
    bad("robots.txt disallows the whole site") if re.search(r"^\s*Disallow:\s*/\s*$", robots, re.M) else ok("robots.txt allows the site")
    bad(".htaccess sets X-Robots-Tag, check it") if "x-robots-tag" in (root / ".htaccess").read_text(encoding="utf-8").lower() else ok(".htaccess sends no X-Robots-Tag")
    # header, footer and ?v= stamps copied into every page (scripts/sync.py)
    sync = subprocess.run([sys.executable, str(root / "scripts" / "sync.py"), "--check"], capture_output=True, text=True)
    print(sync.stdout.rstrip() or sync.stderr.rstrip())
    if sync.returncode:
        failed = True
    check_pages([u[len(SITE) + 1:] or "index.html" for u in urls])
    check_facts()
    git = lambda *a: subprocess.run(["git", *a], cwd=root, capture_output=True, text=True).stdout.strip()
    n, branch = len(git("ls-files", "ui-lab").splitlines()), git("branch", "--show-current")
    if n == 0:
        ok("ui-lab/ not tracked")
    elif branch == "main":
        bad(f"ui-lab/ is tracked on main ({n} files): it would be deployed")
    else:
        print(f"  note  ui-lab/ is tracked on '{branch}' ({n} files); fine here, must be 0 on main")
else:
    print(f"Live site ({SITE})")
    for u in urls:
        status, headers, body = fetch(u)
        if status != 200:
            bad(f"{u}: HTTP {status}")
            continue
        xr = next((v for k, v in headers.items() if k.lower() == "x-robots-tag"), "")
        if re.search(r"noindex|none", xr, re.I):
            bad(f"{u}: X-Robots-Tag header '{xr}'")
        check_html(u, body, u)
    status, _, _ = fetch(SITE + "/ui-lab/proposal/")
    ok("ui-lab/ not on the server") if status == 404 else bad(f"{SITE}/ui-lab/proposal/ answers HTTP {status} (lab is deployed)")
    # code and working files are deployed with the repo but must stay hidden (.htaccess); secrets live outside the site
    for path in ("/booking/src/config.php", "/booking/cron.php", "/partials/footer.html", "/scripts/check-indexing.py", "/docs/", "/README.md", "/.github/workflows/ci.yml"):
        status, _, _ = fetch(SITE + path)
        ok(f"{path} hidden") if status == 404 else bad(f"{SITE}{path} answers HTTP {status} (should be 404, check .htaccess)")

print()
print("PASS: all pages indexable" if not failed else "STOP: fix the FAIL lines")
sys.exit(1 if failed else 0)
