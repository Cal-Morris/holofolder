#!/usr/bin/env bash
# Run only synthetic routes, even when the caller normally reuses a local dev server.
set -euo pipefail
unset E2E_BASE_URL E2E_REUSE NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY
export E2E_KNOWN_FAILURES=include E2E_WORKERS=1
report=$(mktemp)
trap 'rm -f "$report"' EXIT
export PLAYWRIGHT_JSON_OUTPUT_FILE="$report"

# Use Playwright's own reporters so the quarantine reporter cannot reinterpret a failed gate.
cases=(
  'fresh browser shows the server collection'
  'creation device acceptance is pending'
  'offline acceptance, reload, 503'
  'one field finds Pokémon, cards and destinations'
  'native event review, exact durable lost-reply retry'
  'native page turns paint warmed pocket images'
  'offline status leaves binder navigation and Search controls clear'
  'binder pockets allow intentional pinch zoom'
  'Escape discards the draft and arrows stay in the page field'
  'Quick mode owns arrows and jump keys'
)
pattern=$(IFS='|'; echo "${cases[*]}")
bun --no-env-file run test:e2e --project=browser-390x844 --retries=0 --forbid-only --reporter=line,json \
  --grep "$pattern" e2e/{native-production-bootstrap,binder-creation,slot-durable-session,quick-mode,native-recovery,native-page-turn-images,top-banner,ios-focus-zoom,page-turn}.e2e.ts

python3 - "$report" "${cases[@]}" <<'PY'
import json, sys

def check(suite):
    for spec in suite.get('specs', []):
        tests = spec['tests']
        if not tests or any(t['expectedStatus'] != 'passed' or
                            [r['status'] for r in t['results']] != ['passed'] for t in tests):
            raise SystemExit(f"Required browser check did not pass: {spec['title']}")
        yield spec['file'] + ' ' + spec['title']
    for child in suite.get('suites', []):
        yield from check(child)

with open(sys.argv[1]) as report:
    passed = list(check(json.load(report)))
for case in sys.argv[2:]:
    if not any(case in name for name in passed):
        raise SystemExit(f"Missing required browser check: {case}")
print(f"Browser smoke: {len(passed)} passed, zero skipped")
PY
