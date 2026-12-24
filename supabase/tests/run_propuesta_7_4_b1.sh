#!/usr/bin/env bash
# =============================================================================
# Validación LOCAL de la migración 7.4-B1
# (supabase/migrations/20261201000000_etapa7_4_conversacion.sql; sus pruebas,
# reversión y archivos de compatibilidad siguen en supabase/propuestas/7_4_B1/).
# Base PostgreSQL DESCARTABLE.
# =============================================================================
# 0. Verifica el SHA-256 de la migración (el mismo contenido aplicado en Dev).
# 1. Base nueva: shim + migraciones ANTERIORES a B1 (se excluye B1, para
#    aplicarla una sola vez, en el paso 2, y medir su efecto).
# 2. Huellas del baseline y de 7.1 antes; aplica la propuesta; verifica que
#    solo cambió lo previsto (wines.tipo + su CHECK; CHECK de mode).
# 3. Pruebas SQL de la propuesta (privilegios, RLS, CHECKs, append-only,
#    qt_ai_usage, cascada).
# 4. Guarda: re-aplicar aborta.
# 5. Reversión: aborta con sesiones 'open'; aborta con datos sin la marca;
#    con la marca revierte y las huellas vuelven a ser idénticas a las de
#    antes. Se re-aplica y se revierte de nuevo (ciclo limpio).
# 6. Compatibilidad: base aparte con filas preexistentes; la propuesta no
#    altera ninguna fila y wines.tipo queda NULL.
#
# NUNCA apuntar este script a un proyecto Supabase real.
# Uso: PGHOST=/ruta/socket PGPORT=54317 PGUSER=postgres ./supabase/tests/run_propuesta_7_4_b1.sh
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PROP="$ROOT/supabase/propuestas/7_4_B1"
B1_NOMBRE="20261201000000_etapa7_4_conversacion.sql"
B1_SHA256="b770f381cdf45b9837c77e00cbf480f717c1763f0e724ca37fe6a198d8ee07a8"
M="$ROOT/supabase/migrations/$B1_NOMBRE"
R="$PROP/revertir_20261201000000.sql"
DB="${TEST_DB:-micava_p74b1}"
DBC="${DB}_compat"

case "${PGHOST:-}" in
  *supabase.co*|*supabase.com*|*pooler*)
    echo "ABORTADO: PGHOST parece un proyecto Supabase remoto." >&2; exit 1 ;;
esac

PSQL=(psql -X -v ON_ERROR_STOP=1 -q)
TMP="$(mktemp -d)"
cleanup() {
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\" with (force);" >/dev/null 2>&1 || true
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$DBC\" with (force);" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

base_nueva() {
  local db="$1"
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$db\" with (force);"
  "${PSQL[@]}" -d postgres -c "create database \"$db\";"
  if "${PSQL[@]}" -d "$db" -Atc "select 1 from pg_roles where rolname = 'service_role'" | grep -q 1; then
    sed '/^create role /d' "$HERE/local_shim.sql" | "${PSQL[@]}" -d "$db"
  else
    "${PSQL[@]}" -d "$db" -f "$HERE/local_shim.sql"
  fi
  # Solo las migraciones ANTERIORES a B1 (orden por nombre = orden de
  # versión): B1 la aplica este script una sola vez y por separado, y las
  # posteriores (p. ej. B2.1) dependen de ella. Si B1 ya estuviera
  # aplicada, se aborta.
  for f in "$ROOT"/supabase/migrations/*.sql; do
    [[ "$(basename "$f")" < "$B1_NOMBRE" ]] || continue
    "${PSQL[@]}" -d "$db" -f "$f"
  done
  [[ -z "$("${PSQL[@]}" -d "$db" -Atc "select to_regclass('public.recommendation_turns')")" ]] \
    || fallar "la base $db ya tiene B1 aplicada antes del paso de aplicación"
}
huellas() {
  "${PSQL[@]}" -d "$DB" -At -f "$HERE/baseline_fingerprint.sql" > "$TMP/$1.base"
  "${PSQL[@]}" -d "$DB" -At -f "$HERE/etapa7_fingerprint.sql" > "$TMP/$1.e7"
}
fallar() { echo "FALLA: $*" >&2; exit 1; }

echo "== Migración B1: ubicación y contenido"
[[ -f "$M" ]] || fallar "no existe $M"
[[ ! -e "$PROP/$B1_NOMBRE" ]] || fallar "quedó una copia de B1 en $PROP (se aplicaría dos veces)"
sha_b1="$(sha256sum "$M" | awk '{print $1}')"
[[ "$sha_b1" == "$B1_SHA256" ]] || fallar "SHA-256 de B1 distinto del aplicado en Dev: $sha_b1"
echo "   OK: $B1_NOMBRE en supabase/migrations, SHA-256 $B1_SHA256"

echo "== Base $DB: shim + migraciones vigentes anteriores a B1"
base_nueva "$DB"
huellas antes

echo "== Aplicando la propuesta"
"${PSQL[@]}" -d "$DB" -f "$M"
huellas despues

echo "== Solo cambió lo previsto en objetos existentes"
diff "$TMP/antes.base" "$TMP/despues.base" > "$TMP/base.diff" || true
diff "$TMP/antes.e7" "$TMP/despues.e7" > "$TMP/e7.diff" || true
quitadas_base="$(grep -c '^<' "$TMP/base.diff" || true)"
agregadas_base="$(grep '^>' "$TMP/base.diff" | sort || true)"
esperadas_base="$(printf '%s\n' \
  "> column|wines|tipo|text|notnull=false|default=|acl=" \
  "> constraint|wines|wines_tipo_check|CHECK (((tipo IS NULL) OR (tipo = ANY (ARRAY['tinto'::text, 'blanco'::text, 'rosado'::text, 'naranjo'::text, 'espumoso'::text]))))" | sort)"
if [[ "$quitadas_base" == "0" && "$agregadas_base" == "$esperadas_base" ]]; then
  echo "   OK baseline: solo se agregaron wines.tipo y wines_tipo_check"
else
  echo "Diferencias en el baseline:" >&2; cat "$TMP/base.diff" >&2
  fallar "la propuesta cambió otros objetos del baseline"
fi
quitadas_e7="$(grep '^<' "$TMP/e7.diff" || true)"
# La huella de 7.1 lista las funciones intel_*: la nueva intel_turns_guard
# aparece (sin EXECUTE para la API, INVOKER); su hash de cuerpo no se fija acá.
agregadas_e7="$(grep '^>' "$TMP/e7.diff" | sed -E 's/^(> function\|intel_turns_guard\(\)\|secdef=false\|acl=\{postgres=X\/postgres\}\|).*/\1<cuerpo>/' | sort || true)"
esperadas_e7="$(printf '%s\n' \
  "> constraint|recommendation_sessions|recommendation_sessions_mode_check|CHECK ((mode = ANY (ARRAY['food'::text, 'cellar'::text, 'discovery'::text, 'open'::text])))" \
  "> function|intel_turns_guard()|secdef=false|acl={postgres=X/postgres}|<cuerpo>" | sort)"
if [[ "$quitadas_e7" == "< constraint|recommendation_sessions|recommendation_sessions_mode_check|CHECK ((mode = ANY (ARRAY['food'::text, 'cellar'::text, 'discovery'::text])))" \
   && "$agregadas_e7" == "$esperadas_e7" ]]; then
  echo "   OK 7.1: solo cambió el CHECK de mode (+ 'open') y se agregó intel_turns_guard"
else
  echo "Diferencias en 7.1:" >&2; cat "$TMP/e7.diff" >&2
  fallar "la propuesta cambió otros objetos de 7.1"
fi

echo "== Pruebas de la propuesta"
"${PSQL[@]}" -d "$DB" -f "$PROP/prueba_20261201000000.sql"

echo "== Guarda: re-aplicar debe abortar sin cambios"
if "${PSQL[@]}" -d "$DB" -f "$M" 2>"$TMP/guarda.err"; then fallar "la propuesta se re-aplicó"; fi
grep -q "recommendation_turns ya existe" "$TMP/guarda.err" && echo "   OK: abortó por la guarda" || { cat "$TMP/guarda.err" >&2; fallar "abortó por otro motivo"; }

echo "== Reversión"
if "${PSQL[@]}" -d "$DB" -f "$R" 2>"$TMP/rev1.err"; then fallar "revirtió con sesiones open"; fi
grep -q "mode = open" "$TMP/rev1.err" && echo "   OK: aborta con sesiones open" || { cat "$TMP/rev1.err" >&2; fallar "rev1"; }
"${PSQL[@]}" -d "$DB" -c "delete from public.recommendation_sessions where mode = 'open';"
if "${PSQL[@]}" -d "$DB" -f "$R" 2>"$TMP/rev2.err"; then fallar "revirtió con datos sin la marca"; fi
grep -q "revertir_con_datos" "$TMP/rev2.err" && echo "   OK: aborta con datos sin la marca" || { cat "$TMP/rev2.err" >&2; fallar "rev2"; }
{ echo "set micava.revertir_con_datos = 'si';"; cat "$R"; } | "${PSQL[@]}" -d "$DB"
"${PSQL[@]}" -d "$DB" -c "drop schema tests cascade;"
huellas revertida
diff -u "$TMP/antes.base" "$TMP/revertida.base" && diff -u "$TMP/antes.e7" "$TMP/revertida.e7" \
  && echo "   OK: huellas idénticas a las previas a la propuesta" || fallar "la reversión no restauró el estado previo"
[[ "$("${PSQL[@]}" -d "$DB" -Atc "select count(*) from pg_proc where proname in ('qt_ai_usage','intel_turns_guard')")" == "0" ]] || fallar "quedaron funciones de la propuesta"
[[ -z "$("${PSQL[@]}" -d "$DB" -Atc "select to_regclass('public.recommendation_turns')")" ]] || fallar "quedó recommendation_turns"
echo "== Ciclo: re-aplicar y revertir sin datos"
"${PSQL[@]}" -d "$DB" -f "$M"
"${PSQL[@]}" -d "$DB" -f "$R"
huellas ciclo
diff -q "$TMP/antes.base" "$TMP/ciclo.base" >/dev/null && diff -q "$TMP/antes.e7" "$TMP/ciclo.e7" >/dev/null \
  && echo "   OK: aplicar → revertir deja el catálogo idéntico" || fallar "el ciclo no es limpio"

echo "== Compatibilidad con filas preexistentes (base $DBC)"
base_nueva "$DBC"
"${PSQL[@]}" -d "$DBC" -f "$PROP/compat_seed.sql"
antes="$("${PSQL[@]}" -d "$DBC" -At -f "$PROP/compat_snapshot.sql")"
"${PSQL[@]}" -d "$DBC" -f "$M"
despues="$("${PSQL[@]}" -d "$DBC" -At -f "$PROP/compat_snapshot.sql")"
nulos="$("${PSQL[@]}" -d "$DBC" -Atc "select count(*) from public.wines where tipo is null")"
validado="$("${PSQL[@]}" -d "$DBC" -Atc "select bool_and(convalidated) from pg_constraint where conname in ('wines_tipo_check','recommendation_sessions_mode_check')")"
echo "   antes:   $antes"
echo "   después: $despues"
if [[ "$antes" == "$despues" && "$antes" == *"vinos=3"*"sesiones=4"*"items=1"*"eventos=1" && "$nulos" == "3" && "$validado" == "t" ]]; then
  echo "   OK: filas sin cambios, tipo NULL en los 3 vinos, CHECKs validados"
else
  fallar "la propuesta alteró filas existentes (nulos=$nulos, validado=$validado)"
fi

echo
echo "PROPUESTA 7.4-B1: VALIDACIÓN LOCAL OK"
