"""Facts the pages repeat in many places, read from their one source. Used by sync.py (--price) and check-indexing.py.

The session price lives in booking/src/config.php ('price', in haléře): Stripe charges it, so it is the source.
The pages write it as "1 100 Kč" (a space, a no-break space or &nbsp; between the thousands) and as "price": "1100"
in the JSON-LD.
"""
import pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
CONFIG = root / "booking" / "src" / "config.php"
CONFIG_PRICE_RE = re.compile(r"('price' => )(\d+)(,)")
SPACE = r"(?: | |&nbsp;)"

# the extra session (mimořádný termín, weekday / weekend): not booked online, only written on the pages
EXTRA_PRICES = (1800, 2200)

# every file that may name a price: the pages and llms.txt (the booking code takes it from config.php)
def price_files():
    return sorted(root.glob("*.html")) + sorted((root / "rezervace").glob("*.html")) + [root / "llms.txt"]


def config_price():
    """The session price in whole Kč."""
    m = CONFIG_PRICE_RE.search(CONFIG.read_text(encoding="utf-8"))
    if not m:
        raise SystemExit("no 'price' => … in booking/src/config.php")
    return int(m[2]) // 100


def kc(n):
    """1100 -> '1 100' (the thousands split by a plain space)."""
    return f"{n:,}".replace(",", " ")


def amount_re(n):
    """n written on a page: '1 100' with any kind of space, as a whole number followed by Kč or a dash (a range)."""
    return re.compile(r"(?<![\d.,])" + SPACE.join(kc(n).split(" ")) + rf"(?={SPACE}?(?:Kč|–))")


# any amount in Kč written on a page, to compare with the known prices
ANY_AMOUNT_RE = re.compile(rf"(?<![\d.,])(\d{{1,3}}(?:{SPACE}\d{{3}})*){SPACE}?(?=Kč)")
SCHEMA_PRICE_RE = re.compile(r'"price": "(\d+)"')


def amounts(text):
    """Every amount in Kč on a page (as whole numbers), and every JSON-LD price."""
    found = [int(re.sub(r"\D", "", re.sub("&nbsp;", "", m[1]))) for m in ANY_AMOUNT_RE.finditer(text)]
    return found + [int(p) for p in SCHEMA_PRICE_RE.findall(text)]


# The practice's address, as the pages write it. On a move: change it here, then fix every FAIL line of
# check-indexing.py (pages, booking/src/mail.php PLACE, the schema; the schema also needs new geo and hasMap), and the
# wording that names the street without the number ("na Vítkovické ulici"), which no check can find.
STREET, POSTCODE, CITY = "Vítkovická 3299/3a", "702 00", "Ostrava"
# every file that must name it (the footer brings it to every top-level page)
ADDRESS_FILES = ["partials/footer.html", "index.html", "rezervace.html", "rezervace/zruseni.html", "rezervace/sprava.html",
                 "obchodni-podminky.html", "ochrana-osobnich-udaju.html", "llms.txt", "booking/src/mail.php"]
# a street with a house number ("Vítkovická 3299/3a"), to find one that is not STREET
ANY_STREET_RE = re.compile(r"\b[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ][a-záčďéěíňóřšťúůýž]+(?: |&nbsp;|\u00a0)\d{1,5}/\d{1,4}[a-z]?\b")
