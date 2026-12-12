-- =============================================================================
-- ETAPA 7.4 — B2.1: public.qt_registrar_turno(p jsonb)
-- =============================================================================
-- Registra UN intercambio de «¿Qué tomo?» en una sola transacción:
--   1. mensaje del usuario (recommendation_turns, role 'user');
--   2. estado de la sesión (recommendation_sessions.context, con su revisión);
--   3. recomendaciones de la tanda, si las hay (recommendation_items);
--   4. respuesta del asistente (recommendation_turns, role 'assistant').
-- Se guarda todo o nada: cualquier error deshace la transacción completa.
--
-- El servidor calcula la respuesta ANTES, sin escribir ni bloquear nada, y
-- después llama a esta función una sola vez (supabase-js: rpc con service_role).
--
-- Verificaciones (la función no confía en el servidor para ninguna):
--   * el perfil del usuario existe; solo admin y editor pueden recibir
--     recomendaciones de la cava (un viewer nunca recibe ítems);
--   * sesión existente: es del usuario, está activa, tiene el contexto de la
--     conversación (version_contexto = 2), su revisión es la que leyó el
--     servidor y su último turno no tiene más de 2 horas. La fila se bloquea
--     (FOR UPDATE) mientras dura la transacción: de dos pedidos simultáneos
--     sobre la misma revisión, el segundo encuentra la revisión nueva y falla
--     sin escribir nada (qt_turno_en_curso);
--   * la revisión nueva, el número de tanda y los números de turno los fija
--     la base (no se toman de la entrada): sin huecos ni duplicados;
--   * cada ítem es un vino PROPIO ('owned' o 'known', con wine_id); 'new'
--     (etiquetas externas) se rechaza. Además, el trigger
--     intel_check_wine_owner de 7.1 rechaza cualquier vino ajeno.
--
-- Errores propios (SQLSTATE P0001, mensaje = código):
--   qt_entrada_invalida, qt_perfil_no_encontrado, qt_sin_cava,
--   qt_sesion_no_encontrada, qt_sesion_inactiva, qt_sesion_incompatible,
--   qt_turno_en_curso, qt_items_invalidos.
-- Los CHECKs, FKs y triggers de 7.1 y B1 siguen aplicando (p. ej. 23514).
--
-- SECURITY INVOKER con search_path vacío; solo service_role la ejecuta
-- (mismo criterio que qt_ai_usage). No cambia ninguna tabla, columna,
-- policy, grant, trigger ni función existente.
-- Requiere 20261201000000 (B1) aplicada.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.recommendation_turns') is null then
    raise exception 'Migración 7.4-B2.1 no aplicada: falta la migración 20261201000000 (B1).';
  end if;
  if to_regprocedure('public.qt_registrar_turno(jsonb)') is not null then
    raise exception 'Migración 7.4-B2.1 no aplicada: qt_registrar_turno ya existe.';
  end if;
end;
$$;

-- Entrada (jsonb):
--   user_id            uuid del usuario autenticado (lo pone el servidor desde el token)
--   session_id         uuid de una sesión existente, o null para una conversación nueva
--   revision_esperada  revisión leída por el servidor (obligatoria con session_id)
--   sesion_nueva       { mode, engine_version?, model? }   (obligatorio sin session_id)
--   context            objeto con version_contexto = 2 (revision y tanda los fija la base)
--   usuario            { content (texto o null si tocó un chip), interpretation (objeto o null), door }
--   asistente          { content, door, status, error_code?, ai_calls?, input_tokens?,
--                        output_tokens?, cost_usd?, latency_ms?, ai_detail? }
--   items              [{ position, relationship, wine_id, wine_identity, signals?, grounding? }] (0 a 3)
-- Salida (jsonb):
--   { session_id, revision, turno_usuario, turno_asistente, batch_no, context,
--     items: [{ id, position, wine_id }] }
create function public.qt_registrar_turno(p jsonb)
 returns jsonb
 language plpgsql
 volatile
 security invoker
 set search_path to ''
as $function$
declare
  c_uuid       constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_user       uuid;
  v_rol        text;
  v_sesion     uuid;
  v_esperada   integer;
  v_owner      uuid;
  v_status     text;
  v_ctx        jsonb;
  v_rev        integer := 0;
  v_ultimo     integer := 0;
  v_ultima     timestamptz;
  v_items      jsonb;
  v_n_items    integer;
  v_batch      smallint := null;
  v_nuevo_ctx  jsonb;
  v_usuario    jsonb;
  v_asistente  jsonb;
  v_item       jsonb;
  v_id         uuid;
  v_ids        jsonb := '[]'::jsonb;
begin
  -- --- Entrada -----------------------------------------------------------------
  if jsonb_typeof(p) is distinct from 'object'
     or coalesce(p->>'user_id', '') !~ c_uuid
     or jsonb_typeof(p->'context') is distinct from 'object'
     or (p->'context'->>'version_contexto') is distinct from '2'
     or jsonb_typeof(p->'usuario') is distinct from 'object'
     or jsonb_typeof(p->'asistente') is distinct from 'object' then
    raise exception using errcode = 'P0001', message = 'qt_entrada_invalida';
  end if;
  v_user := (p->>'user_id')::uuid;
  v_usuario := p->'usuario';
  v_asistente := p->'asistente';
  v_items := coalesce(p->'items', '[]'::jsonb);
  if jsonb_typeof(v_items) is distinct from 'array' then
    raise exception using errcode = 'P0001', message = 'qt_items_invalidos';
  end if;
  v_n_items := jsonb_array_length(v_items);
  if v_n_items > 3 then
    raise exception using errcode = 'P0001', message = 'qt_items_invalidos';
  end if;

  -- --- Permiso ------------------------------------------------------------------
  select pr.role into v_rol from public.profiles pr where pr.id = v_user;
  if v_rol is null then
    raise exception using errcode = 'P0001', message = 'qt_perfil_no_encontrado';
  end if;
  if v_n_items > 0 and v_rol not in ('admin', 'editor') then
    raise exception using errcode = 'P0001', message = 'qt_sin_cava';
  end if;
  for v_item in select value from jsonb_array_elements(v_items) loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or (v_item->>'relationship') is null
       or (v_item->>'relationship') not in ('owned', 'known')
       or coalesce(v_item->>'wine_id', '') !~ c_uuid then
      raise exception using errcode = 'P0001', message = 'qt_items_invalidos';
    end if;
  end loop;

  -- --- Sesión -------------------------------------------------------------------
  if p->'session_id' is null or jsonb_typeof(p->'session_id') = 'null' then
    if jsonb_typeof(p->'sesion_nueva') is distinct from 'object' then
      raise exception using errcode = 'P0001', message = 'qt_entrada_invalida';
    end if;
    v_sesion := null;
  else
    if coalesce(p->>'session_id', '') !~ c_uuid
       or coalesce(p->>'revision_esperada', '') !~ '^[0-9]+$' then
      raise exception using errcode = 'P0001', message = 'qt_entrada_invalida';
    end if;
    v_sesion := (p->>'session_id')::uuid;
    v_esperada := (p->>'revision_esperada')::integer;

    select s.user_id, s.status, s.context into v_owner, v_status, v_ctx
    from public.recommendation_sessions s
    where s.id = v_sesion
    for update;

    -- ajena e inexistente responden igual
    if v_owner is null or v_owner <> v_user then
      raise exception using errcode = 'P0001', message = 'qt_sesion_no_encontrada';
    end if;
    if v_status <> 'active' then
      raise exception using errcode = 'P0001', message = 'qt_sesion_inactiva';
    end if;
    if (v_ctx->>'version_contexto') is distinct from '2'
       or coalesce(v_ctx->>'revision', '') !~ '^[0-9]+$' then
      raise exception using errcode = 'P0001', message = 'qt_sesion_incompatible';
    end if;
    v_rev := (v_ctx->>'revision')::integer;
    if v_rev <> v_esperada then
      raise exception using errcode = 'P0001', message = 'qt_turno_en_curso';
    end if;

    select coalesce(max(t.turn_no), 0), max(t.created_at) into v_ultimo, v_ultima
    from public.recommendation_turns t
    where t.session_id = v_sesion;
    if v_ultima is not null and v_ultima < now() - interval '2 hours' then
      raise exception using errcode = 'P0001', message = 'qt_sesion_inactiva';
    end if;
  end if;

  -- --- Tanda y estado nuevo (los fija la base) ----------------------------------
  if v_n_items > 0 then
    if v_sesion is null then
      v_batch := 1;
    else
      select coalesce(max(i.batch_no), 0) + 1 into v_batch
      from public.recommendation_items i
      where i.session_id = v_sesion;
    end if;
  end if;
  v_nuevo_ctx := (p->'context') || jsonb_build_object('revision', v_rev + 1);
  if v_batch is not null then
    v_nuevo_ctx := v_nuevo_ctx || jsonb_build_object('tanda', v_batch);
  elsif v_sesion is not null and v_ctx ? 'tanda' then
    v_nuevo_ctx := v_nuevo_ctx || jsonb_build_object('tanda', v_ctx->'tanda');
  else
    v_nuevo_ctx := v_nuevo_ctx || jsonb_build_object('tanda', 0);
  end if;

  if v_sesion is null then
    insert into public.recommendation_sessions
      (user_id, mode, status, initial_input, context, engine_version, model)
    values (
      v_user,
      p->'sesion_nueva'->>'mode',
      'active',
      v_usuario->>'content',
      v_nuevo_ctx,
      p->'sesion_nueva'->>'engine_version',
      p->'sesion_nueva'->>'model'
    )
    returning id into v_sesion;
  else
    update public.recommendation_sessions
    set context = v_nuevo_ctx
    where id = v_sesion;
  end if;

  -- --- Mensaje del usuario ------------------------------------------------------
  insert into public.recommendation_turns (session_id, turn_no, role, content, interpretation, door)
  values (
    v_sesion,
    v_ultimo + 1,
    'user',
    v_usuario->>'content',
    case when jsonb_typeof(v_usuario->'interpretation') = 'object' then v_usuario->'interpretation' end,
    v_usuario->>'door'
  );

  -- --- Recomendaciones ----------------------------------------------------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    insert into public.recommendation_items
      (session_id, batch_no, position, relationship, wine_id, wine_identity, signals, grounding)
    values (
      v_sesion,
      v_batch,
      (v_item->>'position')::smallint,
      v_item->>'relationship',
      (v_item->>'wine_id')::uuid,
      v_item->'wine_identity',
      coalesce(v_item->'signals', '{}'::jsonb),
      case when jsonb_typeof(v_item->'grounding') in ('object', 'array') then v_item->'grounding' end
    )
    returning id into v_id;
    v_ids := v_ids || jsonb_build_array(jsonb_build_object(
      'id', v_id, 'position', (v_item->>'position')::integer, 'wine_id', v_item->>'wine_id'));
  end loop;

  -- --- Respuesta del asistente --------------------------------------------------
  insert into public.recommendation_turns
    (session_id, turn_no, role, content, door, batch_no, status, error_code,
     ai_calls, input_tokens, output_tokens, cost_usd, latency_ms, ai_detail)
  values (
    v_sesion,
    v_ultimo + 2,
    'assistant',
    v_asistente->>'content',
    v_asistente->>'door',
    v_batch,
    coalesce(v_asistente->>'status', 'ok'),
    v_asistente->>'error_code',
    coalesce((v_asistente->>'ai_calls')::smallint, 0),
    coalesce((v_asistente->>'input_tokens')::integer, 0),
    coalesce((v_asistente->>'output_tokens')::integer, 0),
    coalesce((v_asistente->>'cost_usd')::numeric, 0),
    (v_asistente->>'latency_ms')::integer,
    case when jsonb_typeof(v_asistente->'ai_detail') = 'array' then v_asistente->'ai_detail' else '[]'::jsonb end
  );

  return jsonb_build_object(
    'session_id', v_sesion,
    'revision', v_rev + 1,
    'turno_usuario', v_ultimo + 1,
    'turno_asistente', v_ultimo + 2,
    'batch_no', v_batch,
    'context', v_nuevo_ctx,
    'items', v_ids
  );
end;
$function$;

comment on function public.qt_registrar_turno(jsonb) is
  '«¿Qué tomo?» (7.4-B2.1): registra un intercambio completo (turno del usuario, '
  'contexto, ítems y turno del asistente) en una sola transacción. Solo service_role.';

revoke all on function public.qt_registrar_turno(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.qt_registrar_turno(jsonb) to service_role;

commit;
