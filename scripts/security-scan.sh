#!/usr/bin/env bash
# Полный набор проверок безопасности. Запуск: npm run security:full
# Нужны gitleaks (brew install gitleaks) и semgrep (pipx install semgrep). Отсутствующие инструменты пропускаются.
set -u
cd "$(dirname "$0")/.."
fail=0
echo "== 1/4 ESLint (eslint-plugin-security, запрет innerHTML/eval) =="; npx eslint . || fail=1
echo "== 2/4 npm audit (уязвимости зависимостей, порог high) =="; npm audit --audit-level=high || fail=1
echo "== 3/4 Тесты безопасности (src/security) =="; npx vitest run src/security || fail=1
echo "== 4/4 Поиск секретов (gitleaks) и статический анализ (semgrep) =="
if command -v gitleaks >/dev/null; then gitleaks dir . --no-banner --redact || fail=1; else echo "gitleaks не установлен, пропуск"; fi
if command -v semgrep >/dev/null; then semgrep --config p/typescript --config p/react --config p/owasp-top-ten --config p/secrets --metrics=off --error src index.html || fail=1; else echo "semgrep не установлен, пропуск"; fi
exit $fail
