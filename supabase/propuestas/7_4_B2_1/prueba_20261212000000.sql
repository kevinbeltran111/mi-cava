-- =============================================================================
-- PRUEBAS — MIGRACIÓN 7.4-B2.1 (public.qt_registrar_turno)
-- =============================================================================
-- Corre como superusuario sobre una base DESCARTABLE con shim y TODAS las
-- migraciones aplicadas (run_migracion_7_4_b2_1.sh). Crea datos de prueba;
-- nunca ejecutar sobre una base real. Termina con error si alguna falla.
-- La concurrencia con dos conexiones se prueba en el script, no acá.
-- =============================================================================

\set ON_ERROR_STOP 1
set client_min_messages = warning;

drop schema if exists tests cascade;
create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create table tests.results (
  n serial primary key, grupo text not null, label text not null, ok boolean not null, detail text
);
grant insert on tests.results to anon, authenticated, service_role;
grant usage on sequence tests.results_n_seq to anon, authenticated, service_role;

create function tests.uid(c text) returns uuid language sql immutable
as $$ select ('00000000-0000-0000-0000-00000000000' || c)::uuid $$;

create function tests.switch(p_role text, p_uid uuid) returns void language plpgsql
as $$
begin
  if p_role = 'postgres' then
    reset role;
    perform set_config('request.jwt.claims', '', true);
    return;
  end if;
  perform set_config('request.jwt.claims',
    case when p_uid is null then json_build_object('role', p_role)::text
         else json_build_object('role', p_role, 'sub', p_uid)::text end, true);
  execute format('set local role %I', p_role);
end;
$$;

create function tests.record(g text, l text, ok boolean, d text) returns void language sql
as $$ insert into tests.results (grupo, label, ok, detail) values (g, l, ok, d) $$;

create function tests.ok(g text, l text, p_role text, p_uid uuid, p_sql text) returns void language plpgsql
as $$
begin
  perform tests.switch(p_role, p_uid);
  begin
    execute p_sql;
  exception when others then
    perform tests.switch('postgres', null);
    perform tests.record(g, l, false, 'error inesperado ' || sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform tests.switch('postgres', null);
  perform tests.record(g, l, true, null);
end;
$$;

-- Falla con uno de los SQLSTATE esperados y, si se indica, con ese mensaje.
create function tests.fails(g text, l text, p_role text, p_uid uuid, p_sql text, p_states text[], p_msg text default null)
returns void language plpgsql
as $$
declare st text; msg text;
begin
  perform tests.switch(p_role, p_uid);
  begin
    execute p_sql;
  exception when others then
    st := sqlstate; msg := sqlerrm;
    perform tests.switch('postgres', null);
    perform tests.record(g, l, st = any (p_states) and (p_msg is null or msg = p_msg), st || ': ' || msg);
    return;
  end;
  perform tests.switch('postgres', null);
  perform tests.record(g, l, false, 'no falló (se esperaba ' || array_to_string(p_states, '/') || coalesce(' ' || p_msg, '') || ')');
end;
$$;

create function tests.eq(g text, l text, p_sql text, p_expected text) returns void language plpgsql
as $$
declare v text;
begin
  begin
    execute p_sql into v;
  exception when others then
    perform tests.record(g, l, false, 'error ' || sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform tests.record(g, l, v is not distinct from p_expected, 'obtenido ' || coalesce(v, 'NULL') || ', esperado ' || coalesce(p_expected, 'NULL'));
end;
$$;

-- Huella de las filas de conversación (para verificar «no escribió nada»).
create function tests.huella() returns text language sql
as $$
  select (select count(*) from public.recommendation_sessions)::text || '/'
      || (select count(*) from public.recommendation_turns)::text || '/'
      || (select count(*) from public.recommendation_items)::text || '/'
      || coalesce((select string_agg(id::text || '=' || (context->>'revision'), ',' order by id) from public.recommendation_sessions), '')
$$;

-- Entrada de un intercambio. s = session_id (null: conversación nueva).
create function tests.entrada(p_user uuid, p_s uuid, p_rev integer, p_items jsonb default '[]'::jsonb,
                              p_user_content text default 'Que abro de mi cava?', p_asist_content text default 'Te propongo...')
returns jsonb language sql
as $$
  select jsonb_build_object(
    'user_id', p_user,
    'session_id', p_s,
    'revision_esperada', p_rev,
    'sesion_nueva', jsonb_build_object('mode', 'cellar', 'engine_version', '7.4-B2.1', 'model', null),
    'context', jsonb_build_object('version_contexto', 2, 'entrada', 'que_tomo', 'puerta_actual', 'cellar',
                                  'revision', 999, 'tanda', 999),
    'usuario', jsonb_build_object('content', p_user_content,
                                  'interpretation', jsonb_build_object('version', 1, 'origen', 'texto', 'intenciones', jsonb_build_array('elegir'), 'puerta', 'cellar'),
                                  'door', 'cellar'),
    'asistente', jsonb_build_object('content', p_asist_content, 'door', 'cellar', 'status', 'ok'),
    'items', p_items)
$$;

create function tests.item(p_pos integer, p_wine uuid, p_rel text default 'owned') returns jsonb language sql
as $$ select jsonb_build_object('position', p_pos, 'relationship', p_rel, 'wine_id', p_wine,
                                'wine_identity', jsonb_build_object('nombre', 'PRUEBA ' || p_pos),
                                'signals', jsonb_build_object('rol', case when p_pos = 1 then 'principal' else 'alternativa' end),
                                'grounding', jsonb_build_object('afirmaciones', '[]'::jsonb)) $$;

-- Guarda el session_id devuelto en una variable de la sesión de psql.
create function tests.registrar_como(p_var text, p jsonb) returns void language plpgsql
as $$
declare r jsonb;
begin
  r := public.qt_registrar_turno(p);
  perform set_config('tests.' || p_var, r->>'session_id', false);
end;
$$;

create function tests.s(p_var text) returns uuid language sql
as $$ select nullif(current_setting('tests.' || p_var, true), '')::uuid $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Datos: A (editor), B (editor), V (viewer)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values
  (tests.uid('a'), 'a@prueba.local'), (tests.uid('b'), 'b@prueba.local'), (tests.uid('c'), 'v@prueba.local');
insert into public.profiles (id, nombre, role) values
  (tests.uid('a'), 'A', 'editor'), (tests.uid('b'), 'B', 'editor'), (tests.uid('c'), 'V', 'viewer');
insert into public.wines (id, nombre, varietal, user_id) values
  ('10000000-0000-4000-8000-0000000000a1', 'PRUEBA A1', 'Malbec', tests.uid('a')),
  ('10000000-0000-4000-8000-0000000000a2', 'PRUEBA A2', 'Pinot Noir', tests.uid('a')),
  ('10000000-0000-4000-8000-0000000000b1', 'PRUEBA B1', 'Merlot', tests.uid('b'));

-- -----------------------------------------------------------------------------
-- 1. Privilegios
-- -----------------------------------------------------------------------------
select tests.record('privilegios', 'EXECUTE solo service_role',
  has_function_privilege('service_role', 'public.qt_registrar_turno(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.qt_registrar_turno(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.qt_registrar_turno(jsonb)', 'execute'), null);
select tests.record('privilegios', 'SECURITY INVOKER con search_path fijado',
  exists (select 1 from pg_proc where oid = 'public.qt_registrar_turno(jsonb)'::regprocedure
          and not prosecdef and proconfig is not null), null);
select tests.fails('privilegios', 'authenticated no la ejecuta', 'authenticated', tests.uid('a'),
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null)) $q$, array['42501']);
select tests.fails('privilegios', 'anon no la ejecuta', 'anon', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null)) $q$, array['42501']);

-- -----------------------------------------------------------------------------
-- 2. Turno inicial: sesión, dos turnos, ítems y revisión 1, todo junto
-- -----------------------------------------------------------------------------
select tests.ok('inicial', 'service_role registra el primer intercambio con 2 ítems', 'service_role', null,
  $q$ select tests.registrar_como('s1', tests.entrada(tests.uid('a'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1'), tests.item(2, '10000000-0000-4000-8000-0000000000a2')))) $q$);
select tests.eq('inicial', 'sesión del usuario, activa, mode cellar',
  $q$ select user_id::text || '/' || status || '/' || mode from public.recommendation_sessions where id = tests.s('s1') $q$,
  '00000000-0000-0000-0000-00000000000a/active/cellar');
select tests.eq('inicial', 'turnos 1 (user) y 2 (assistant, tanda 1)',
  $q$ select string_agg(turn_no || ':' || role || ':' || coalesce(batch_no::text, '-'), ',' order by turn_no) from public.recommendation_turns where session_id = tests.s('s1') $q$,
  '1:user:-,2:assistant:1');
select tests.eq('inicial', 'dos ítems en la tanda 1',
  $q$ select string_agg(batch_no || ':' || position, ',' order by position) from public.recommendation_items where session_id = tests.s('s1') $q$,
  '1:1,1:2');
select tests.eq('inicial', 'la base fija revisión 1 y tanda 1 (ignora los valores de la entrada)',
  $q$ select (context->>'revision') || '/' || (context->>'tanda') || '/' || (context->>'version_contexto') from public.recommendation_sessions where id = tests.s('s1') $q$,
  '1/1/2');
select tests.eq('inicial', 'initial_input = texto del usuario',
  $q$ select initial_input from public.recommendation_sessions where id = tests.s('s1') $q$, 'Que abro de mi cava?');

-- -----------------------------------------------------------------------------
-- 3. Turno siguiente con la revisión correcta
-- -----------------------------------------------------------------------------
select tests.ok('siguiente', 'revisión 1 → turnos 3 y 4, sin ítems', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 1)) $q$);
select tests.eq('siguiente', 'turnos correlativos 1..4',
  $q$ select string_agg(turn_no::text, ',' order by turn_no) from public.recommendation_turns where session_id = tests.s('s1') $q$, '1,2,3,4');
select tests.eq('siguiente', 'revisión 2; la tanda se conserva',
  $q$ select (context->>'revision') || '/' || (context->>'tanda') from public.recommendation_sessions where id = tests.s('s1') $q$, '2/1');
select tests.ok('siguiente', 'revisión 2 con un ítem → tanda 2', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 2,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a2')))) $q$);
select tests.eq('siguiente', 'tanda 2 en el turno 6 y en el contexto',
  $q$ select (select batch_no::text from public.recommendation_turns where session_id = tests.s('s1') and turn_no = 6)
            || '/' || (select context->>'tanda' from public.recommendation_sessions where id = tests.s('s1')) $q$, '2/2');

-- -----------------------------------------------------------------------------
-- 4. Rechazos: ninguno escribe nada
-- -----------------------------------------------------------------------------
-- Sesión cerrada, sesión estructurada (sin version_contexto) y sesión vieja.
insert into public.recommendation_sessions (id, user_id, mode, status, context, ended_at) values
  ('20000000-0000-4000-8000-0000000000c1', tests.uid('a'), 'cellar', 'completed', '{"version_contexto": 2, "revision": 1}', now()),
  ('20000000-0000-4000-8000-0000000000c2', tests.uid('a'), 'cellar', 'active', '{"entrada": "elegir_de_mi_cava", "revision": 1}', null),
  ('20000000-0000-4000-8000-0000000000c3', tests.uid('a'), 'cellar', 'active', '{"version_contexto": 2, "revision": 1}', null);
-- Turnos de hace 3 horas (se saltea el trigger que fija created_at).
set session_replication_role = replica;
insert into public.recommendation_turns (session_id, turn_no, role, content, door, created_at) values
  ('20000000-0000-4000-8000-0000000000c3', 1, 'user', 'hola', 'open', now() - interval '3 hours'),
  ('20000000-0000-4000-8000-0000000000c3', 2, 'assistant', 'hola', 'open', now() - interval '3 hours');
set session_replication_role = origin;

select set_config('tests.antes', tests.huella(), false);

select tests.fails('rechazos', 'revisión vieja → qt_turno_en_curso', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 1)) $q$, array['P0001'], 'qt_turno_en_curso');
select tests.fails('rechazos', 'sesión de otro usuario → qt_sesion_no_encontrada', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('b'), tests.s('s1'), 3)) $q$, array['P0001'], 'qt_sesion_no_encontrada');
select tests.fails('rechazos', 'sesión inexistente → qt_sesion_no_encontrada', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), '20000000-0000-4000-8000-0000000000ff', 1)) $q$, array['P0001'], 'qt_sesion_no_encontrada');
select tests.fails('rechazos', 'sesión cerrada → qt_sesion_inactiva', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), '20000000-0000-4000-8000-0000000000c1', 1)) $q$, array['P0001'], 'qt_sesion_inactiva');
select tests.fails('rechazos', 'sesión de la versión estructurada → qt_sesion_incompatible', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), '20000000-0000-4000-8000-0000000000c2', 1)) $q$, array['P0001'], 'qt_sesion_incompatible');
select tests.fails('rechazos', 'último turno de hace más de 2 horas → qt_sesion_inactiva', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), '20000000-0000-4000-8000-0000000000c3', 1)) $q$, array['P0001'], 'qt_sesion_inactiva');
select tests.fails('rechazos', 'viewer con ítems → qt_sin_cava', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('c'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1')))) $q$, array['P0001'], 'qt_sin_cava');
select tests.fails('rechazos', 'perfil inexistente → qt_perfil_no_encontrado', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada('00000000-0000-0000-0000-0000000000ee', null, null)) $q$, array['P0001'], 'qt_perfil_no_encontrado');
select tests.fails('rechazos', 'ítem «new» (etiqueta externa) → qt_items_invalidos', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1', 'new')))) $q$, array['P0001'], 'qt_items_invalidos');
select tests.fails('rechazos', 'ítem sin wine_id → qt_items_invalidos', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1') - 'wine_id'))) $q$, array['P0001'], 'qt_items_invalidos');
select tests.fails('rechazos', 'cuatro ítems → qt_items_invalidos', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1'), tests.item(2, '10000000-0000-4000-8000-0000000000a2'),
                          tests.item(3, '10000000-0000-4000-8000-0000000000a1'), tests.item(3, '10000000-0000-4000-8000-0000000000a2')))) $q$,
  array['P0001'], 'qt_items_invalidos');
select tests.fails('rechazos', 'contexto sin version_contexto → qt_entrada_invalida', 'service_role', null,
  $q$ select public.qt_registrar_turno(jsonb_set(tests.entrada(tests.uid('a'), null, null), '{context}', '{"revision": 1}')) $q$, array['P0001'], 'qt_entrada_invalida');
select tests.fails('rechazos', 'conversación nueva sin sesion_nueva → qt_entrada_invalida', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null) - 'sesion_nueva') $q$, array['P0001'], 'qt_entrada_invalida');
select tests.fails('rechazos', 'sesión sin revision_esperada → qt_entrada_invalida', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), null)) $q$, array['P0001'], 'qt_entrada_invalida');

select tests.record('rechazos', 'ningún rechazo escribió filas ni cambió revisiones',
  tests.huella() = current_setting('tests.antes'), tests.huella() || ' vs ' || current_setting('tests.antes'));

-- -----------------------------------------------------------------------------
-- 5. Todo o nada: un error en cualquier paso deshace el intercambio entero
-- -----------------------------------------------------------------------------
select tests.fails('atomicidad', 'conversación nueva con un vino ajeno → trigger 7.1 (23514)', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), null, null,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1'), tests.item(2, '10000000-0000-4000-8000-0000000000b1')))) $q$, array['23514']);
select tests.fails('atomicidad', 'sesión existente con un vino ajeno → 23514', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 3,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000b1')))) $q$, array['23514']);
select tests.fails('atomicidad', 'respuesta de más de 4000 caracteres → CHECK (23514)', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 3, '[]', 'hola', repeat('x', 4001))) $q$, array['23514']);
select tests.fails('atomicidad', 'mensaje del usuario en blanco → CHECK (23514)', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 3, '[]', '   ')) $q$, array['23514']);
select tests.fails('atomicidad', 'puerta inválida en la respuesta → CHECK (23514)', 'service_role', null,
  $q$ select public.qt_registrar_turno(jsonb_set(tests.entrada(tests.uid('a'), tests.s('s1'), 3), '{asistente,door}', '"bodega"')) $q$, array['23514']);
select tests.fails('atomicidad', 'posición repetida en la tanda → UNIQUE (23505)', 'service_role', null,
  $q$ select public.qt_registrar_turno(tests.entrada(tests.uid('a'), tests.s('s1'), 3,
        jsonb_build_array(tests.item(1, '10000000-0000-4000-8000-0000000000a1'), tests.item(1, '10000000-0000-4000-8000-0000000000a2')))) $q$, array['23505']);

select tests.record('atomicidad', 'ningún fallo dejó sesiones, turnos, ítems ni revisiones a medias',
  tests.huella() = current_setting('tests.antes'), tests.huella() || ' vs ' || current_setting('tests.antes'));

-- -----------------------------------------------------------------------------
-- 6. Viewer sin ítems y mensaje por chip (sin texto)
-- -----------------------------------------------------------------------------
select tests.ok('viewer', 'viewer registra un intercambio sin ítems', 'service_role', null,
  $q$ select tests.registrar_como('sv', tests.entrada(tests.uid('c'), null, null)) $q$);
select tests.eq('viewer', 'dos turnos, ningún ítem',
  $q$ select (select count(*) from public.recommendation_turns where session_id = tests.s('sv'))::text || '/'
          || (select count(*) from public.recommendation_items where session_id = tests.s('sv'))::text $q$, '2/0');
select tests.ok('chip', 'chip sin texto: content null en el turno del usuario', 'service_role', null,
  $q$ select tests.registrar_como('sc', jsonb_set(tests.entrada(tests.uid('a'), null, null), '{usuario,content}', 'null')) $q$);
select tests.eq('chip', 'turno del usuario sin texto e initial_input null',
  $q$ select coalesce((select content from public.recommendation_turns where session_id = tests.s('sc') and turn_no = 1), 'NULO') || '/'
          || coalesce((select initial_input from public.recommendation_sessions where id = tests.s('sc')), 'NULO') $q$, 'NULO/NULO');

-- -----------------------------------------------------------------------------
-- 7. Lectura por RLS: cada usuario ve solo los turnos de sus sesiones
-- -----------------------------------------------------------------------------
create function tests.cuenta_turnos(p_uid uuid) returns bigint language plpgsql
as $$
declare n bigint;
begin
  perform tests.switch('authenticated', p_uid);
  select count(*) into n from public.recommendation_turns;
  perform tests.switch('postgres', null);
  return n;
end;
$$;
select tests.eq('rls', 'A ve sus 10 turnos (s1: 6, sc: 2, c3: 2)', $q$ select tests.cuenta_turnos(tests.uid('a'))::text $q$, '10');
select tests.eq('rls', 'B no ve turnos ajenos', $q$ select tests.cuenta_turnos(tests.uid('b'))::text $q$, '0');

-- -----------------------------------------------------------------------------
-- RESUMEN
-- -----------------------------------------------------------------------------
\echo
\echo '== Fallas (si hay)'
select n, grupo, label, detail from tests.results where not ok order by n;
\echo '== Resumen por grupo'
select grupo, count(*) filter (where ok) as pass, count(*) filter (where not ok) as fail
from tests.results group by grupo order by min(n);

do $$
declare f int; t int;
begin
  select count(*) filter (where not ok), count(*) into f, t from tests.results;
  if f > 0 then
    raise exception 'PRUEBAS MIGRACION 7.4-B2.1: % de % fallaron', f, t;
  end if;
  raise warning 'PRUEBAS MIGRACION 7.4-B2.1: % de % OK', t, t;
end $$;
