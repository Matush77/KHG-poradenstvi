#!/usr/bin/env bash
# Update the test site (test.khgporadenstvi.cz) to the pushed main, in one SSH connection.
#
#   scripts/deploy-test.sh                  keep the password as it is now (on or off)
#   scripts/deploy-test.sh --password on    turn the password on
#   scripts/deploy-test.sh --password off   turn it off (the noindex header stays)
#   scripts/deploy-test.sh --tests          also run the booking tests there (for booking changes)
#
# Why a script: the test copy's .htaccess carries a local block (password + noindex) after the committed
# file. A patch fails whenever the end of .htaccess changed, so the block is appended again after each pull,
# in the same command, so the copy is open for seconds at most. The block is ~/htaccess-test-block.txt on the
# server; "off" appends it without the Auth/Require lines. It never touches the live site (public_html).
set -euo pipefail

want=keep tests=0
while [ $# -gt 0 ]; do
  case "$1" in
    --password) want="${2:-}"; shift 2 ;;
    --tests) tests=1; shift ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done
case "$want" in keep|on|off) ;; *) echo "--password takes on or off" >&2; exit 2 ;; esac

ssh -o ConnectTimeout=20 khg-hosting WANT="$want" TESTS="$tests" bash -s <<'REMOTE'
set -u
cd ~/test_html || exit 1
block=~/htaccess-test-block.txt
if [ "$WANT" = keep ]; then
  if grep -q '^ *AuthType Basic' .htaccess; then WANT=on; else WANT=off; fi
fi
before=$(git log -1 --oneline)
git checkout -- .htaccess
git pull --ff-only -q; pulled=$?
# the block goes back even if the pull failed
if [ "$WANT" = on ]; then
  cat "$block" >> .htaccess
else
  grep -Ev '^ *(Auth|<RequireAny>|</RequireAny>|Require |# Stripe)' "$block" \
    | sed 's|^\(<If[^>]*>\)$|\1\n  # Password OFF (scripts/deploy-test.sh --password off); turn on: --password on|' >> .htaccess
fi
echo "before: $before"
echo "now:    $(git log -1 --oneline)"
[ $pulled -eq 0 ] || echo "!! git pull failed (exit $pulled); the block is back, the files are as before"
code=$(curl -s -o /dev/null -w '%{http_code}' https://test.khgporadenstvi.cz/)
robots=$(curl -s -I https://test.khgporadenstvi.cz/ -u x:x | grep -ci 'x-robots-tag: noindex' || true)
echo "password: $WANT, test site answers $code"
if [ "$WANT" = on ] && [ "$code" != 401 ]; then echo "!! expected 401 with the password on"; pulled=1; fi
if [ "$WANT" = off ] && [ "$code" != 200 ]; then echo "!! expected 200 with the password off"; pulled=1; fi
[ "$robots" -ge 1 ] || { echo "!! no noindex header"; pulled=1; }
if [ "$TESTS" = 1 ]; then /usr/bin/php84 booking/tests/run.php | grep -E '^FAIL|checks, ' || pulled=1; fi
exit $pulled
REMOTE
