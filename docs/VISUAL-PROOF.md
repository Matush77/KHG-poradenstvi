# CI and the visual proof

## What runs on GitHub

Neither workflow deploys: going live stays the manual Deploy button in the hosting panel.

| Workflow | When | What it checks | Fails when |
|---|---|---|---|
| CI (`ci.yml`) | every push to `main` and pull request, ~1 min | `scripts/check-indexing.py` (header, footer, CSS and stamps in step; every page indexable), `php booking/tests/run.php` (offline, dummy keys) | any check fails |
| Visual proof (`visual.yml`) | by hand only: Actions → Visual proof → Run workflow | screenshots of every page and state, at a chosen commit (default the one before the tip) vs the branch tip; 20 widths by default (15–20 min), 10 if unticked | a page does not load or throws a JavaScript error |

Run the visual proof for a change that should look the same but touches shared CSS or JS (cleanup, refactor),
after pushing and before updating the test site. Set "before" to the last commit before the refactor when it
spans several commits. A visual difference does **not** fail the run; the summary page lists what differs and
the "visual-diff" artifact holds the pictures (changed pixels in red). For a refactor the list must be empty.
Ordinary visible changes don't need it: the owner's check on the test site covers them.

## The visual proof (`scripts/visual/`)

`proof.py` serves the site twice with PHP's built-in server (before = a commit unpacked with `git archive`,
after = the working tree) and `shoot.py` takes screenshots with Playwright (headless Chromium):

- every top-level page and `rezervace/zruseni.html`, full page, at 10 widths: one inside each band between
  the CSS breakpoints (320, 375, 540, 620, 700, 740, 800, 900, 1010, 1280). `--all-widths` shoots 20, also
  next to each breakpoint: use it for a refactor of shared CSS, where a break can sit right at a breakpoint;
- states: after scrolling, menu open (phone widths), homepage FAQ / more reviews / gallery lightbox, quiz
  start / first answer / results (first and last answers), booking calendar / day / time / form errors
  (with and without `?forma=osobne`), and every element forced into `:hover` and into `:focus-visible`;
- also the computed transition, cursor, outline, z-index etc. of every element (not visible in a still picture).

Each side is shot twice; an image counts as different only if no "before" shot equals any "after" shot. Tiny
differences (≤ 300 px) are listed apart: so far always the one-pixel edge of the hidden skip link.

Booking: CI has no Google calendar, so the booking page shows its error message and only that state is
compared. On your own machine `--real-booking` reads the real free times (read-only, `~/.config/khg`).

## Running it locally

The same proof can run on your own machine before committing (with `--all-widths` for a shared CSS refactor),
when you want the answer before the commit exists.

Needs Python with `playwright` and `pillow` plus Playwright's Chromium (about 700 MB in
`~/.cache/ms-playwright`). On the owner's machine that is the virtual environment `ui-lab/cascade/.venv`
(set up 23 Nov); elsewhere: `python3 -m venv .venv && .venv/bin/pip install playwright pillow &&
.venv/bin/python -m playwright install chromium`.

```bash
ui-lab/cascade/.venv/bin/python scripts/visual/proof.py                     # working tree vs last commit
ui-lab/cascade/.venv/bin/python scripts/visual/proof.py --before 759f08f    # vs any commit
ui-lab/cascade/.venv/bin/python scripts/visual/proof.py --all-widths        # 20 widths (shared CSS refactor)
ui-lab/cascade/.venv/bin/python scripts/visual/proof.py --pages index.html,cenik.html --real-booking
```

Output: `scripts/visual/shots/report.md` and `scripts/visual/shots/diff/` (ignored by git). About 6 minutes
for the whole site on 12 cores. Ports 8880 and 8881 must be free.
