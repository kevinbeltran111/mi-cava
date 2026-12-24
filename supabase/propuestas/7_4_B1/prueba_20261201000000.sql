-- =============================================================================
-- PRUEBAS — PROPUESTA 7.4-B1 (recommendation_turns, mode 'open', wines.tipo,
-- qt_ai_usage)
-- =============================================================================
-- Corre como superusuario sobre una base DESCARTABLE con shim, baselines,
-- migraciones vigentes y la propuesta aplicados (run_propuesta_7_4_b1.sh).
-- Crea datos de prueba; nunca ejecutar sobre una base real.
-- Termina con error si alguna prueba falla.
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

create function tests.fails(g text, l text, p_role text, p_uid uuid, p_sql text, p_states text[]) returns void language plpgsql
as $$
declare st text; msg text;
begin
  perform tests.switch(p_role, p_uid);
  begin
    execute p_sql;
  exception when others then
    st := sqlstate; msg := sqlerrm;
    perform tests.switch('postgres', null);
    perform tests.record(g, l, st = any (p_states), st || ': ' || msg);
    return;
  end;
  perform tests.switch('postgres', null);
  perform tests.record(g, l, false, 'no falló (se esperaba ' || array_to_string(p_states, '/') || ')');
end;
$$;

create function tests.eq(g text, l text, p_role text, p_uid uuid, p_sql text, p_expected numeric) returns void language plpgsql
as $$
declare v numeric;
begin
  perform tests.switch(p_role, p_uid);
  begin
    execute p_sql into v;
  exception when others then
    perform tests.switch('postgres', null);
    perform tests.record(g, l, false, 'error ' || sqlstate || ': ' || sqlerrm);
    return;
  end;
  perform tests.switch('postgres', null);
  perform tests.record(g, l, v is not distinct from p_expected, 'obtenido ' || coalesce(v::text, 'NULL') || ', esperado ' || p_expected);
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Datos: A (editor), B (editor), V (viewer)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values
  (tests.uid('a'), 'a@prueba.local'), (tests.uid('b'), 'b@prueba.local'), (tests.uid('c'), 'v@prueba.local');
insert into public.profiles (id, nombre, role) values
  (tests.uid('a'), 'A', 'editor'), (tests.uid('b'), 'B', 'editor'), (tests.uid('c'), 'V', 'viewer');
insert into public.wines (id, nombre, varietal, user_id) values
  ('10000000-0000-4000-8000-00000000000a', 'PRUEBA A', 'Malbec', tests.uid('a')),
  ('10000000-0000-4000-8000-00000000000b', 'PRUEBA B', 'Merlot', tests.uid('b'));

-- -----------------------------------------------------------------------------
-- 1. Esquema y privilegios
-- -----------------------------------------------------------------------------
do $$
declare got text; r record;
  expected jsonb := '{"anon":"", "authenticated":"SELECT", "service_role":"INSERT,SELECT"}';
begin
  perform tests.record('esquema', 'recommendation_turns existe con RLS',
    (select relrowsecurity from pg_class where oid = 'public.recommendation_turns'::regclass), null);
  for r in select key as grantee, value #>> '{}' as want from jsonb_each(expected) loop
    select coalesce(string_agg(privilege_type, ',' order by privilege_type), '') into got
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'recommendation_turns' and grantee = r.grantee;
    perform tests.record('privilegios', 'turns → ' || r.grantee, got = r.want, 'obtenido [' || got || '] esperado [' || r.want || ']');
  end loop;
  perform tests.record('privilegios', 'turns: PUBLIC sin privilegios',
    not exists (select 1 from information_schema.role_table_grants
                where table_schema = 'public' and table_name = 'recommendation_turns' and grantee = 'PUBLIC'), null);
  perform tests.record('privilegios', 'turns: una sola policy, SELECT para authenticated',
    (select count(*) from pg_policies where tablename = 'recommendation_turns') = 1
    and exists (select 1 from pg_policies where tablename = 'recommendation_turns' and cmd = 'SELECT' and roles = '{authenticated}'), null);
  perform tests.record('privilegios', 'qt_ai_usage: EXECUTE solo service_role',
    has_function_privilege('service_role', 'public.qt_ai_usage(uuid,timestamptz,timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'public.qt_ai_usage(uuid,timestamptz,timestamptz)', 'execute')
    and not has_function_privilege('anon', 'public.qt_ai_usage(uuid,timestamptz,timestamptz)', 'execute'), null);
  perform tests.record('privilegios', 'qt_ai_usage: SECURITY INVOKER con search_path fijado',
    exists (select 1 from pg_proc where oid = 'public.qt_ai_usage(uuid,timestamptz,timestamptz)'::regprocedure
            and not prosecdef and proconfig is not null), null);
  perform tests.record('privilegios', 'intel_turns_guard: sin EXECUTE para la API, INVOKER, search_path fijado',
    not has_function_privilege('anon', 'public.intel_turns_guard()', 'execute')
    and not has_function_privilege('authenticated', 'public.intel_turns_guard()', 'execute')
    and not has_function_privilege('service_role', 'public.intel_turns_guard()', 'execute')
    and exists (select 1 from pg_proc where oid = 'public.intel_turns_guard()'::regprocedure and not prosecdef and proconfig is not null), null);
  perform tests.record('esquema', 'wines.tipo: text, NULL, sin default',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wines'
            and column_name = 'tipo' and data_type = 'text' and is_nullable = 'YES' and column_default is null), null);
  perform tests.record('esquema', 'SECURITY DEFINER sigue siendo solo intel_check_wine_owner (entre intel_* y qt_*)',
    (select array_agg(proname::text order by proname) from pg_proc
      where pronamespace = 'public'::regnamespace and (proname like 'intel\_%' or proname like 'qt\_%') and prosecdef)
    = array['intel_check_wine_owner'], null);
end $$;

-- -----------------------------------------------------------------------------
-- 2. wines.tipo (policies vigentes de wines, sin cambios)
-- -----------------------------------------------------------------------------
select tests.eq('wines.tipo', 'filas existentes quedan en NULL', 'postgres', null,
  $q$ select count(*) from public.wines where tipo is not null $q$, 0);
select tests.ok('wines.tipo', 'el dueño (editor) confirma el tipo', 'authenticated', tests.uid('a'),
  $q$ update public.wines set tipo = 'tinto' where id = '10000000-0000-4000-8000-00000000000a' $q$);
select tests.eq('wines.tipo', 'quedó tinto', 'postgres', null,
  $q$ select count(*) from public.wines where id = '10000000-0000-4000-8000-00000000000a' and tipo = 'tinto' $q$, 1);
select tests.fails('wines.tipo', 'valor fuera del catálogo', 'authenticated', tests.uid('a'),
  $q$ update public.wines set tipo = 'Tinto' where id = '10000000-0000-4000-8000-00000000000a' $q$, array['23514']);
select tests.fails('wines.tipo', 'valor vacío', 'authenticated', tests.uid('a'),
  $q$ update public.wines set tipo = '' where id = '10000000-0000-4000-8000-00000000000a' $q$, array['23514']);
select tests.ok('wines.tipo', 'el dueño puede volver a NULL (no confirmado)', 'authenticated', tests.uid('a'),
  $q$ update public.wines set tipo = null where id = '10000000-0000-4000-8000-00000000000a' $q$);
select tests.ok('wines.tipo', 'otro usuario: el UPDATE no alcanza la fila (RLS)', 'authenticated', tests.uid('b'),
  $q$ update public.wines set tipo = 'blanco' where id = '10000000-0000-4000-8000-00000000000a' $q$);
select tests.eq('wines.tipo', 'la fila de A sigue sin tipo', 'postgres', null,
  $q$ select count(*) from public.wines where id = '10000000-0000-4000-8000-00000000000a' and tipo is null $q$, 1);
select tests.ok('wines.tipo', 'alta de vino con tipo', 'authenticated', tests.uid('a'),
  $q$ insert into public.wines (id, nombre, user_id, tipo) values ('10000000-0000-4000-8000-0000000000aa', 'PRUEBA A2', '00000000-0000-0000-0000-00000000000a', 'espumoso') $q$);
select tests.ok('wines.tipo', 'upsert de edición sin tipo conserva el tipo', 'authenticated', tests.uid('a'),
  $q$ insert into public.wines (id, nombre, user_id) values ('10000000-0000-4000-8000-0000000000aa', 'PRUEBA A2 editado', '00000000-0000-0000-0000-00000000000a')
      on conflict (id) do update set nombre = excluded.nombre $q$);
select tests.eq('wines.tipo', 'tras el upsert sigue espumoso', 'postgres', null,
  $q$ select count(*) from public.wines where id = '10000000-0000-4000-8000-0000000000aa' and tipo = 'espumoso' and nombre = 'PRUEBA A2 editado' $q$, 1);

-- -----------------------------------------------------------------------------
-- 3. recommendation_sessions.mode = 'open'
-- -----------------------------------------------------------------------------
select tests.ok('mode', 'service_role crea una sesión open', 'service_role', null,
  $q$ insert into public.recommendation_sessions (id, user_id, mode) values ('20000000-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'open') $q$);
select tests.ok('mode', 'las tres puertas siguen válidas', 'service_role', null,
  $q$ insert into public.recommendation_sessions (id, user_id, mode) values
      ('20000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'cellar'),
      ('20000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'food'),
      ('20000000-0000-4000-8000-0000000000a3', '00000000-0000-0000-0000-00000000000a', 'discovery'),
      ('20000000-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'open') $q$);
select tests.fails('mode', 'otro valor sigue rechazado', 'service_role', null,
  $q$ insert into public.recommendation_sessions (user_id, mode) values ('00000000-0000-0000-0000-00000000000a', 'chat') $q$, array['23514']);
select tests.fails('mode', 'authenticated no crea sesiones (sin cambios de 7.1)', 'authenticated', tests.uid('a'),
  $q$ insert into public.recommendation_sessions (user_id, mode) values ('00000000-0000-0000-0000-00000000000a', 'open') $q$, array['42501']);

-- -----------------------------------------------------------------------------
-- 4. recommendation_turns
-- -----------------------------------------------------------------------------
select tests.ok('turns', 'turno del usuario', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, interpretation)
      values ('20000000-0000-4000-8000-00000000000a', 1, 'user', '¿Qué es un vino de guarda?', 'open', '{"intenciones":["aprender"]}') $q$);
select tests.ok('turns', 'turno del asistente con uso de IA', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, ai_calls, input_tokens, output_tokens, cost_usd, latency_ms, ai_detail)
      values ('20000000-0000-4000-8000-00000000000a', 2, 'assistant', 'Respondió qué es un vino de guarda.', 'open', 2, 7500, 1000, 0.04, 2100,
              '[{"tarea":"interprete","modelo":"m1"},{"tarea":"redactor","modelo":"m2"}]') $q$);
select tests.ok('turns', 'turno del asistente degradado sin IA', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, door, status, error_code, batch_no)
      values ('20000000-0000-4000-8000-0000000000a1', 1, 'assistant', 'cellar', 'degraded', 'ia_cuota_usuario_dia', 1) $q$);
select tests.fails('turns', 'turno repetido en la sesión', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 1, 'user', 'otra', 'open') $q$, array['23505']);
select tests.fails('turns', 'turn_no 0', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 0, 'user', 'x', 'open') $q$, array['23514']);
select tests.fails('turns', 'rol desconocido', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 9, 'system', 'x', 'open') $q$, array['23514']);
select tests.fails('turns', 'texto del usuario de más de 1000 caracteres', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', repeat('x', 1001), 'open') $q$, array['23514']);
select tests.fails('turns', 'texto del usuario en blanco', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', '   ', 'open') $q$, array['23514']);
select tests.fails('turns', 'puerta desconocida', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', 'x', 'chat') $q$, array['23514']);
select tests.fails('turns', 'uso de IA en un turno del usuario', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, ai_calls, cost_usd) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', 'x', 'open', 1, 0.01) $q$, array['23514']);
select tests.fails('turns', 'tanda en un turno del usuario', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, batch_no) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', 'x', 'open', 1) $q$, array['23514']);
select tests.fails('turns', 'costo negativo', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, door, ai_calls, cost_usd) values ('20000000-0000-4000-8000-00000000000a', 9, 'assistant', 'open', 1, -1) $q$, array['23514']);
select tests.fails('turns', 'interpretación que no es objeto', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, interpretation) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', 'x', 'open', '[1]') $q$, array['23514']);
select tests.fails('turns', 'sesión inexistente', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-0000000000ff', 1, 'user', 'x', 'open') $q$, array['23503']);
select tests.ok('turns', 'created_at lo fija la base', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door, created_at) values ('20000000-0000-4000-8000-0000000000a2', 1, 'user', 'risotto', 'food', '2000-01-01') $q$);
select tests.eq('turns', 'created_at ignoró el valor recibido', 'postgres', null,
  $q$ select count(*) from public.recommendation_turns where session_id = '20000000-0000-4000-8000-0000000000a2' and created_at > now() - interval '1 hour' $q$, 1);

-- append-only
select tests.fails('turns', 'service_role no actualiza (sin grant)', 'service_role', null,
  $q$ update public.recommendation_turns set content = 'cambiado' where turn_no = 1 $q$, array['42501']);
select tests.fails('turns', 'service_role no borra (sin grant)', 'service_role', null,
  $q$ delete from public.recommendation_turns $q$, array['42501']);
select tests.fails('turns', 'ni siquiera postgres actualiza (trigger)', 'postgres', null,
  $q$ update public.recommendation_turns set content = 'cambiado' where turn_no = 1 $q$, array['42501']);

-- lectura: RLS por sesión
select tests.eq('turns', 'A ve sus 4 turnos', 'authenticated', tests.uid('a'),
  $q$ select count(*) from public.recommendation_turns $q$, 4);
select tests.ok('turns', 'B: turno propio', 'service_role', null,
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, door, ai_calls, cost_usd) values ('20000000-0000-4000-8000-00000000000b', 1, 'assistant', 'open', 1, 0.5) $q$);
select tests.eq('turns', 'B no ve los turnos de A', 'authenticated', tests.uid('b'),
  $q$ select count(*) from public.recommendation_turns where session_id = '20000000-0000-4000-8000-00000000000a' $q$, 0);
select tests.eq('turns', 'B ve el suyo', 'authenticated', tests.uid('b'),
  $q$ select count(*) from public.recommendation_turns $q$, 1);
select tests.fails('turns', 'authenticated no inserta turnos', 'authenticated', tests.uid('a'),
  $q$ insert into public.recommendation_turns (session_id, turn_no, role, content, door) values ('20000000-0000-4000-8000-00000000000a', 9, 'user', 'x', 'open') $q$, array['42501']);
select tests.fails('turns', 'anon no lee turnos', 'anon', null,
  $q$ select count(*) from public.recommendation_turns $q$, array['42501']);

-- -----------------------------------------------------------------------------
-- 5. qt_ai_usage (los turnos se crean "ahora": los períodos se mueven alrededor)
-- -----------------------------------------------------------------------------
select tests.eq('uso', 'A: turnos con IA en el mes (solo asistente con ai_calls > 0)', 'service_role', null,
  $q$ select user_turns_month from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now() - interval '1 hour', now() - interval '1 day') $q$, 1);
select tests.eq('uso', 'A: día que empieza después del turno → 0', 'service_role', null,
  $q$ select user_turns_day from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now() + interval '1 hour', now() - interval '1 day') $q$, 0);
select tests.eq('uso', 'A: día que lo incluye → 1', 'service_role', null,
  $q$ select user_turns_day from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now() - interval '1 hour', now() - interval '1 day') $q$, 1);
select tests.eq('uso', 'costo global del mes suma A y B', 'service_role', null,
  $q$ select global_cost_month from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now() - interval '1 hour', now() - interval '1 day') $q$, 0.54);
select tests.eq('uso', 'mes que empieza después → costo 0', 'service_role', null,
  $q$ select global_cost_month from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now() + interval '1 hour', now() + interval '1 hour') $q$, 0);
select tests.eq('uso', 'usuario sin turnos → 0', 'service_role', null,
  $q$ select user_turns_month from public.qt_ai_usage('00000000-0000-0000-0000-00000000000c', now() - interval '1 hour', now() - interval '1 day') $q$, 0);
select tests.fails('uso', 'authenticated no ejecuta qt_ai_usage', 'authenticated', tests.uid('a'),
  $q$ select * from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now(), now()) $q$, array['42501']);
select tests.fails('uso', 'anon no ejecuta qt_ai_usage', 'anon', null,
  $q$ select * from public.qt_ai_usage('00000000-0000-0000-0000-00000000000a', now(), now()) $q$, array['42501']);

-- -----------------------------------------------------------------------------
-- 6. Cascada
-- -----------------------------------------------------------------------------
select tests.ok('cascada', 'borrar la sesión (postgres) borra sus turnos', 'postgres', null,
  $q$ delete from public.recommendation_sessions where id = '20000000-0000-4000-8000-0000000000a2' $q$);
select tests.eq('cascada', 'sin turnos huérfanos', 'postgres', null,
  $q$ select count(*) from public.recommendation_turns where session_id = '20000000-0000-4000-8000-0000000000a2' $q$, 0);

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
    raise exception 'PRUEBAS PROPUESTA 7.4-B1: % de % fallaron', f, t;
  end if;
  raise warning 'PRUEBAS PROPUESTA 7.4-B1: % de % OK', t, t;
end $$;
