# KHG Poradenství

Production website for a psychotherapy and counselling practice in the Czech Republic.

**Live site:** [khgporadenstvi.cz](https://khgporadenstvi.cz)

The site is in Czech and built with plain HTML, CSS and JavaScript: no framework, no build step, no runtime dependencies. I designed, built and maintain it for a real client, and it is in active use.

## What's in it

- **Homepage** with services, pricing, credentials, an FAQ accordion and an office photo gallery with a lightbox
- **Blog** with 10 long-form articles
- **Four self-assessment quizzes** (overthinking, procrastination, healthy boundaries, toxic relationships). Scoring runs entirely in the browser, so answers never leave the visitor's device. In the toxic-relationship quiz, high-risk results also show emergency and crisis-line contacts.
- **Own booking** (`rezervace.html` + `booking/`, PHP and SQLite): Stripe payment, Google Calendar events and Meet links, e-mails, cancelling and moving by link, and an hours page for the owner. Every "Objednat se" button links to it.
- **Privacy page.** The site uses no analytics or tracking and shows no cookie notice; `js/privacy-consent.js` only expires saved quiz progress after a day.

## Technical highlights

**Shared parts, generated and committed.** The hosting serves the repository as it is (no build on the server), so the shared parts live in `partials/` and `python3 scripts/sync.py` writes them into every page; the result is committed. Never edit them inside a page; edit the partial and run the script. It:

1. puts `partials/head.html` (favicons, font preloads) into every top-level page's `<head>`;
2. puts `partials/header.html` into every top-level page and marks the active menu item (Ceník, Blog, Kvízy);
3. puts `partials/footer.html` into every top-level page;
4. builds each page's CSS, the one inline `<style id="proposal">`, from `partials/theme/`: `base.css` (+ the page's `base-*` part) + `core.css` + the page's own part(s) + `tail.css` + `brand.css`. `theme_for()` in the script says which parts a page gets; a new page needs a line there. Comments and rules whose classes or ids the page (and its JS) never uses are left out, so each page carries only CSS that can apply to it. The pages in `rezervace/` carry their own CSS; the client's cancel page gets the site header with only the CSS it needs, isolated in a shadow root;
5. stamps every local `.js` link with `?v=<hash of the file>`, so JS can be cached for a year and a changed file still gets a new address. Never edit `?v=` by hand. Fonts are cached for a year too: a changed font gets a new file name;
6. writes `sitemap.xml` from the pages that have a canonical link and no `noindex`.

`python3 scripts/sync.py --price 1200` changes the session price in `booking/src/config.php` (what Stripe charges) and on every page. Bookings already paid keep their own amount in e-mails and on the cancel and owner pages.

`python3 scripts/sync.py --check` only reports pages that are out of step; `scripts/check-indexing.py` runs it, and also checks every `<img>` (width/height, priority, file there), each public page's description and Open Graph tags, that every Kč amount on the pages is the price in `config.php` or an extra-session price, and that the address is the same everywhere (`scripts/site_facts.py`). The quizzes share `js/quiz-engine.js`; each quiz page defines its questions and results in an inline script.

**SEO and structured data.** Every content page has its own meta description, canonical URL and Open Graph tags. The homepage has JSON-LD markup (`LocalBusiness`, `Person`, `Service`, `OfferCatalog`, `FAQPage`), and the site has a generated `sitemap.xml` and a hand-written `robots.txt`.

**Performance.**
- Fonts (Inter and Fraunces) are self-hosted as subset WOFF2 files (`fonts/Inter/Inter-LatinExt-var.woff2`, `fonts/Fraunces/Fraunces-500-Soft-cs.woff2`), each with its licence (`OFL.txt`).
- Images are WebP, served at 640 px or 1200 px depending on screen size.
- Images below the fold load lazily.
- No third-party scripts.

**Accessibility.**
- Semantic landmarks
- Keyboard-operable menu, accordion and lightbox, with correct `aria-expanded` and `aria-hidden` states
- Animations turn off for visitors who prefer reduced motion

**Hosting.** Runs on Apache shared hosting (WEBKITTY.eu). `.htaccess` redirects `www` to the bare domain and serves a custom 404 page while keeping the 404 status code.

## Project structure

```
├── index.html, blog.html, cenik.html, kviz.html, …   pages (deployed)
├── blog-*.html, quiz-*.html                          articles and quizzes
├── js/  fonts/  images/                              assets (deployed; all CSS is inline, from partials/theme/)
├── partials/                                         shared header, footer, theme/ (all CSS)
├── booking/                                          booking back end (PHP); tests in booking/tests/run.php
├── scripts/                                          sync.py, site_facts.py, check-indexing.py, deploy-test.sh, visual/ (screenshot proof)
├── .github/workflows/ci.yml                          CI: checks + booking tests; visual.yml: manual visual proof (docs/VISUAL-PROOF.md)
└── docs/                                             developer notes
```

`partials/`, `scripts/`, `docs/` and `booking/` are not served: the site is deployed from this repository by Git, so they are on the server, but `.htaccess` answers any request for them with a 404 (the booking API is reached only through `/api/`).

## Running locally

Any static file server works for the pages; the booking needs PHP:

```bash
python3 -m http.server 8000                              # pages only
php -S 127.0.0.1:8830 -t . booking/router.php           # pages + booking API
php booking/tests/run.php                               # booking tests (offline, dummy keys)
phpstan analyse                                         # booking static analysis, level 5 (phpstan.neon; phar from github.com/phpstan/phpstan/releases)
```

## What I'd do differently

The sync script works well at about 20 pages, but it does part of what a static site generator such as Eleventy does. If the blog grows a lot, I'd move to one so articles can be written in Markdown; the hosting deploys a Git branch as it is, so the build would run in GitHub Actions and push its output to a branch the hosting deploys.

## License and content

The source code is published as a portfolio sample. All article text, photographs, logos and branding belong to KHG Poradenství (Mgr. Kristýna Hriciková Glattová) and are shown here with permission. All rights reserved; please do not reuse the content.

Built by [@Matush77](https://github.com/Matush77).
