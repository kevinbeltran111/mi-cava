#!/usr/bin/env bash
# =============================================================================
# E2E 7.4-B2.2: «¿Qué tomo?» conversacional en Chrome (celular y escritorio)
# con la app real compilada y el handler real de /api/que-tomo sobre el doble
# EN MEMORIA (tests/que-tomo/e2e/servidor_memoria.mjs). No usa ninguna base de
# datos ni Supabase real. Deja las capturas en SHOTS_DIR.
#   PLAYWRIGHT_CORE=/ruta/playwright-core/index.mjs [CHROME_BIN=...] \
#   [SHOTS_DIR=...] bash supabase/tests/run_que_tomo_e2e_local.sh
# =============================================================================
set -euo pipefail
: "${PLAYWRIGHT_CORE:?Definí PLAYWRIGHT_CORE}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
PUERTO="${E2E_PORT:-54397}"
DIST="$(mktemp -d)"
trap 'rm -rf "$DIST"' EXIT
# Dos compilaciones: "oculta" es la publicable (sin la variable) y "libre" tiene
# el campo de mensaje, para seguir probando las capacidades conversacionales.
compilar() { # $1 = carpeta; el resto, variables extra
  local destino="$DIST/$1"; shift
  ( cd "$RAIZ" && env -u VITE_QT_ESCRITURA_LIBRE VITE_SUPABASE_URL="http://127.0.0.1:$PUERTO" VITE_SUPABASE_ANON_KEY="anon-de-prueba" "$@" \
      npx vite build --outDir "$destino" --emptyOutDir >/dev/null )
}
compilar oculta
compilar libre VITE_QT_ESCRITURA_LIBRE=true
cd "$RAIZ"
export E2E_PORT="$PUERTO" PLAYWRIGHT_CORE CHROME_BIN="${CHROME_BIN:-/usr/bin/google-chrome}" SHOTS_DIR="${SHOTS_DIR:-/tmp/que-tomo-shots}"
echo "== Escritura oculta (compilación publicable)"
APP_DIST="$DIST/oculta" node --test --test-concurrency=1 tests/que-tomo/e2e/que_tomo_sin_escritura.e2e.mjs
echo "== Escritura libre (VITE_QT_ESCRITURA_LIBRE=true)"
APP_DIST="$DIST/libre" node --test --test-concurrency=1 tests/que-tomo/e2e/que_tomo.e2e.mjs
