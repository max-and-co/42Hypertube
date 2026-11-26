#!/usr/bin/env bash
# Hypertube QA: test every requirement of subject v7.1 (tests/SUBJECT_MATRIX.md).
#
#   tests/run.sh            fresh stack -> backend -> e2e -> server logs -> report -> teardown
#   KEEP_STACK=1 tests/run.sh   same, but leave the stack running (http://localhost:18080)
#
# Everything runs in the compose project "hypertube-qa" on its own network,
# with no access to the internet: upstreams are local fakes (tests/stack).
# It never touches containers outside that project.
set -uo pipefail
cd "$(dirname "$0")/.."

PROJECT=hypertube-qa
PORT=18080
OUT=tests/.qa/out
export QA_UID="$(id -u)" QA_GID="$(id -g)"
dc() { docker compose -p "$PROJECT" --project-directory . -f docker-compose.yml -f tests/docker-compose.test.yml "$@"; }
step() { printf '\n\033[1m== %s ==\033[0m\n' "$*"; }

teardown() {
  if [ "${KEEP_STACK:-0}" = 1 ]; then
    echo "Stack kept: http://localhost:$PORT (stop: docker compose -p $PROJECT down -v)"
  else
    step "Teardown"
    dc --profile runner down -v --remove-orphans >/dev/null 2>&1 && echo "hypertube-qa removed"
  fi
}

step "Prepare"
dc --profile runner down -v --remove-orphans >/dev/null 2>&1  # leftovers of an interrupted run (this project only)
if ss -ltn 2>/dev/null | grep -qE "[:.]$PORT\b"; then
  echo "Port $PORT is already in use: stop whatever listens there first." >&2
  exit 2
fi
rm -rf tests/.qa
mkdir -p "$OUT"
tests/tools/make_certs.sh tests/.qa/certs
# Production nginx config, with the login rate limit raised: the suites log in
# hundreds of times from one address. Everything else is byte for byte the same.
sed -e 's#rate=10r/m#rate=6000r/m#' -e 's#burst=10 #burst=500 #g' nginx/nginx.conf > tests/.qa/nginx.conf
if [ "$(diff nginx/nginx.conf tests/.qa/nginx.conf | grep -c '^>')" != 3 ]; then
  echo "nginx.conf changed shape: update the rate-limit substitution in tests/run.sh" >&2
  exit 2
fi
# The worktree's git directory lives outside the repository mount: list the
# tracked files here for the secrets / .gitignore tests.
git ls-files > "$OUT/git-ls-files.txt"
trap teardown EXIT

step "Build and start the stack"
if ! dc up -d --build --wait; then
  dc ps
  dc logs --tail 50
  exit 1
fi
dc --profile runner build -q backend-tests e2e-tests || exit 1

step "Backend tests (pytest)"
dc run --rm backend-tests -q --deselect test_zz_logs.py --junitxml=/out/backend-junit.xml
backend=$?

step "End-to-end tests (Playwright: Chromium + Firefox, desktop + 390x844)"
dc run --rm e2e-tests
e2e=$?

step "Server logs (no traceback, error or warning)"
dc logs --no-color user-service torrent-service nextjs nginx > "$OUT/app-logs.txt" 2>&1
dc run --rm -e QA_PHASE=logs backend-tests -q test_zz_logs.py --junitxml=/out/logs-junit.xml
logs=$?

step "Summary per requirement"
python3 tests/tools/report.py --out "$OUT" --matrix tests/SUBJECT_MATRIX.md ${WRITE_MATRIX:+--write}
report=$?

echo
echo "backend exit=$backend  e2e exit=$e2e  logs exit=$logs  report exit=$report"
if [ $backend -eq 0 ] && [ $e2e -eq 0 ] && [ $logs -eq 0 ] && [ $report -eq 0 ]; then
  echo "RESULT: GREEN"
  exit 0
fi
echo "RESULT: RED"
exit 1
