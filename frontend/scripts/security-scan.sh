#!/usr/bin/env bash
# Full set of security checks. Run: npm run security:full
# Needs gitleaks (brew install gitleaks) and semgrep (pipx install semgrep). Missing tools are skipped.
set -u
cd "$(dirname "$0")/.."
fail=0
echo "== 1/4 ESLint (eslint-plugin-security, innerHTML/eval ban) =="; npx eslint . || fail=1
echo "== 2/4 npm audit (dependency vulnerabilities, high threshold) =="; npm audit --audit-level=high || fail=1
echo "== 3/4 Security tests (src/security) =="; npx vitest run src/security || fail=1
echo "== 4/4 Secret search (gitleaks) and static analysis (semgrep) =="
if command -v gitleaks >/dev/null; then gitleaks dir . --no-banner --redact || fail=1; else echo "gitleaks is not installed, skipping"; fi
if command -v semgrep >/dev/null; then semgrep --config p/typescript --config p/react --config p/owasp-top-ten --config p/secrets --metrics=off --error src index.html || fail=1; else echo "semgrep is not installed, skipping"; fi
exit $fail
