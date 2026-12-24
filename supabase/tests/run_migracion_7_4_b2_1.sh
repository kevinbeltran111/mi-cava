#!/usr/bin/env bash
# =============================================================================
# Validación LOCAL de la migración 7.4-B2.1
# (supabase/migrations/20261212000000_etapa7_4_registrar_turno.sql; pruebas y
# reversión en supabase/propuestas/7_4_B2_1/). Base PostgreSQL DESCARTABLE.
# =============================================================================
# 1. Base nueva: shim + migraciones vigentes ANTERIORES a B2.1 (incluida B1).
# 2. Huellas del baseline y de 7.1; aplica B2.1; verifica que las huellas no
#    cambian (solo se agrega una función qt_*, que las huellas no listan) y
#    que la función existe con sus permisos.
# 3. Pruebas SQL (privilegios, turno inicial y siguiente, rechazos sin
#    escrituras, todo o nada, viewer, chip, RLS).
# 4. Concurrencia real con DOS conexiones: A registra y retiene la
#    transacción; B, con la misma revisión, espera el bloqueo y falla con
#    qt_turno_en_curso; quedan exactamente los turnos de A.
# 5. Guarda: re-aplicar aborta. Reversión: huellas idénticas y sin la
#    función; re-aplicar y revertir de nuevo (ciclo limpio).
#
# NUNCA apuntar este script a un proyecto Supabase real.
# Uso: PGHOST=/ruta/socket PGPORT=54317 PGUSER=postgres ./supabase/tests/run_migracion_7_4_b2_1.sh
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PROP="$ROOT/supabase/propuestas/7_4_B2_1"
NOMBRE="20261212000000_etapa7_4_registrar_turno.sql"
M="$ROOT/supabase/migrations/$NOMBRE"
R="$PROP/revertir_20261212000000.sql"
DB="${TEST_DB:-micava_p74b21}"

case "${PGHOST:-}" in
  *supabase.co*|*supabase.com*|*pooler*)
    echo "ABORTADO: PGHOST parece un proyecto Supabase remoto." >&2; exit 1 ;;
esac

PSQL=(psql -X -v ON_ERROR_STOP=1 -q)
TMP="$(mktemp -d)"
cleanup() {
  "${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\" with (force);" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
fallar() { echo "FALLA: $*" >&2; exit 1; }

[[ -f "$M" ]] || fallar "no existe $M"

echo "== Base $DB: shim + migraciones vigentes anteriores a B2.1"
"${PSQL[@]}" -d postgres -c "drop database if exists \"$DB\" with (force);"
"${PSQL[@]}" -d postgres -c "create database \"$DB\";"
if "${PSQL[@]}" -d "$DB" -Atc "select 1 from pg_roles where rolname = 'service_role'" | grep -q 1; then
  sed '/^create role /d' "$HERE/local_shim.sql" | "${PSQL[@]}" -d "$DB"
else
  "${PSQL[@]}" -d "$DB" -f "$HERE/local_shim.sql"
fi
for f in "$ROOT"/supabase/migrations/*.sql; do
  [[ "$(basename "$f")" == "$NOMBRE" ]] && continue
  "${PSQL[@]}" -d "$DB" -f "$f"
done
[[ -z "$("${PSQL[@]}" -d "$DB" -Atc "select to_regprocedure('public.qt_registrar_turno(jsonb)')")" ]] \
  || fallar "la base ya tiene B2.1 antes del paso de aplicación"
[[ "$("${PSQL[@]}" -d "$DB" -Atc "select to_regclass('public.recommendation_turns')")" == "recommendation_turns" ]] \
  || fallar "falta B1 en la base"

huellas() {
  "${PSQL[@]}" -d "$DB" -At -f "$HERE/baseline_fingerprint.sql" > "$TMP/$1.base"
  "${PSQL[@]}" -d "$DB" -At -f "$HERE/etapa7_fingerprint.sql" > "$TMP/$1.e7"
}
huellas antes

echo "== Aplicando B2.1"
"${PSQL[@]}" -d "$DB" -f "$M"
huellas despues
diff -u "$TMP/antes.base" "$TMP/despues.base" && diff -u "$TMP/antes.e7" "$TMP/despues.e7" \
  && echo "   OK: huellas del baseline y de 7.1 sin cambios" || fallar "B2.1 cambió objetos existentes"
[[ "$("${PSQL[@]}" -d "$DB" -Atc "select count(*) from pg_proc where proname = 'qt_registrar_turno'")" == "1" ]] \
  || fallar "falta qt_registrar_turno"
echo "   OK: qt_registrar_turno(jsonb) creada"

echo "== Pruebas SQL de B2.1"
"${PSQL[@]}" -d "$DB" -f "$PROP/prueba_20261212000000.sql"

echo "== Concurrencia con dos conexiones"
# Usuario y sesión propios de esta prueba.
"${PSQL[@]}" -d "$DB" <<'SQL'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000cc', 'conc@prueba.local');
insert into public.profiles (id, nombre, role) values ('00000000-0000-0000-0000-0000000000cc', 'Conc', 'editor');
SQL
entrada() {
  # $1 = session_id o null, $2 = revision_esperada o null, $3 = texto
  local s="null" r="null"
  [[ "$1" != "null" ]] && s="\"$1\""
  [[ "$2" != "null" ]] && r="$2"
  printf '%s' "{\"user_id\":\"00000000-0000-0000-0000-0000000000cc\",\"session_id\":$s,\"revision_esperada\":$r,\
\"sesion_nueva\":{\"mode\":\"open\"},\"context\":{\"version_contexto\":2,\"puerta_actual\":\"open\"},\
\"usuario\":{\"content\":\"$3\",\"interpretation\":null,\"door\":\"open\"},\
\"asistente\":{\"content\":\"respuesta\",\"door\":\"open\",\"status\":\"degraded\"},\"items\":[]}"
}
SC="$("${PSQL[@]}" -d "$DB" -At -c "set role service_role; select public.qt_registrar_turno('$(entrada null null inicial)'::jsonb)->>'session_id';")"
[[ "$SC" =~ ^[0-9a-f-]{36}$ ]] || fallar "no se creó la sesión de concurrencia ($SC)"
# A: registra con revisión 1 y retiene la transacción 3 segundos.
"${PSQL[@]}" -d "$DB" -At >"$TMP/a.out" 2>"$TMP/a.err" <<SQL &
begin;
set local role service_role;
select (public.qt_registrar_turno('$(entrada "$SC" 1 "pedido A")'::jsonb))->>'turno_usuario';
select pg_sleep(3);
commit;
SQL
PA=$!
sleep 1
# B: misma revisión; debe esperar el bloqueo de A y después fallar.
inicio=$(date +%s%N)
if "${PSQL[@]}" -d "$DB" -At -c "set role service_role; select public.qt_registrar_turno('$(entrada "$SC" 1 "pedido B")'::jsonb);" >"$TMP/b.out" 2>"$TMP/b.err"; then
  wait "$PA" || true
  fallar "B se registró con una revisión vieja"
fi
fin=$(date +%s%N)
wait "$PA" || { cat "$TMP/a.err" >&2; fallar "A no se registró"; }
espera_ms=$(( (fin - inicio) / 1000000 ))
grep -q "qt_turno_en_curso" "$TMP/b.err" || { cat "$TMP/b.err" >&2; fallar "B falló por otro motivo"; }
[[ "$espera_ms" -ge 1000 ]] || fallar "B no esperó el bloqueo de A (${espera_ms} ms)"
estado="$("${PSQL[@]}" -d "$DB" -At -c "select string_agg(turn_no || ':' || role || ':' || coalesce(content, '-'), ',' order by turn_no) from public.recommendation_turns where session_id = '$SC'")"
rev="$("${PSQL[@]}" -d "$DB" -At -c "select context->>'revision' from public.recommendation_sessions where id = '$SC'")"
[[ "$estado" == "1:user:inicial,2:assistant:respuesta,3:user:pedido A,4:assistant:respuesta" && "$rev" == "2" ]] \
  || fallar "estado inesperado tras la concurrencia: [$estado] revisión $rev"
echo "   OK: B esperó ${espera_ms} ms, falló con qt_turno_en_curso y no escribió; quedaron los turnos 1-4 y la revisión 2"

echo "== Guarda: re-aplicar debe abortar"
if "${PSQL[@]}" -d "$DB" -f "$M" 2>"$TMP/guarda.err"; then fallar "B2.1 se re-aplicó"; fi
grep -q "qt_registrar_turno ya existe" "$TMP/guarda.err" && echo "   OK: abortó por la guarda" || { cat "$TMP/guarda.err" >&2; fallar "abortó por otro motivo"; }

echo "== Reversión"
"${PSQL[@]}" -d "$DB" -c "drop schema tests cascade;"
"${PSQL[@]}" -d "$DB" -f "$R"
huellas revertida
diff -q "$TMP/antes.base" "$TMP/revertida.base" >/dev/null && diff -q "$TMP/antes.e7" "$TMP/revertida.e7" >/dev/null \
  || fallar "la reversión cambió las huellas"
[[ -z "$("${PSQL[@]}" -d "$DB" -Atc "select to_regprocedure('public.qt_registrar_turno(jsonb)')")" ]] || fallar "quedó la función"
echo "   OK: sin la función y con las huellas previas"
echo "== Ciclo: re-aplicar y revertir"
"${PSQL[@]}" -d "$DB" -f "$M"
"${PSQL[@]}" -d "$DB" -f "$R"
huellas ciclo
diff -q "$TMP/antes.base" "$TMP/ciclo.base" >/dev/null && diff -q "$TMP/antes.e7" "$TMP/ciclo.e7" >/dev/null \
  && echo "   OK: aplicar → revertir deja el catálogo idéntico" || fallar "el ciclo no es limpio"

echo
echo "MIGRACION 7.4-B2.1: VALIDACION LOCAL OK"
