-- =============================================================================
-- ETAPA 7.4 — B1: PROPUESTA DE MIGRACIÓN PARA «¿QUÉ TOMO?» CONVERSACIONAL
-- =============================================================================
-- ESTADO: PROPUESTA. No está en supabase/migrations y NO se aplica en
-- Supabase remoto sin autorización expresa. El número 20261201000000 es
-- provisional: se asigna el definitivo al aprobarla.
--
-- Tres cambios, todos aditivos o compatibles con los datos existentes:
--
--   1. public.recommendation_turns (tabla nueva, append-only)
--      Turnos de la conversación: texto del usuario, interpretación
--      estructurada, puerta vigente, tanda generada, estado y uso de IA
--      (tokens, costo, latencia, modelo, versión de prompt). Sirve para
--      continuidad, trazabilidad y límites de uso.
--      Acceso: el usuario LEE los turnos de sus sesiones (RLS); solo
--      service_role inserta. Nadie actualiza ni borra (las bajas son por
--      cascada desde la sesión, como items y events).
--
--   2. recommendation_sessions.mode admite 'open'
--      Conversación iniciada sin puerta. mode sigue registrando la puerta
--      INICIAL; la puerta de cada turno va en recommendation_turns.door.
--      El CHECK se reemplaza por uno más amplio: toda fila existente lo
--      cumple (se valida en la misma transacción).
--
--   3. public.wines.tipo (columna nueva, NULL)
--      Tipo de vino confirmado por el usuario: tinto, blanco, rosado,
--      naranjo o espumoso (los mismos valores que
--      user_preferences.preferred_wine_types). NULL = no confirmado.
--      No se rellena nada: las filas existentes quedan en NULL y el tipo NO
--      se deduce de la variedad (decisión de 7.3-B). La cubren los grants y
--      las policies vigentes de wines (sin cambios).
--
-- Además, public.qt_ai_usage(): agregados de uso de IA para los límites
-- (SECURITY INVOKER, solo service_role puede ejecutarla).
--
-- No modifica ninguna otra tabla, columna, policy, grant, trigger ni función.
-- Requiere 20261025000000 (7.1) y 20261110000000 (7.2-A) aplicadas.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Guardas
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.recommendation_sessions') is null
     or to_regclass('public.recommendation_items') is null then
    raise exception 'Migración 7.4-B1 no aplicada: faltan las tablas de Etapa 7.1.';
  end if;
  if not exists (select 1 from pg_attribute
                 where attrelid = 'public.user_preferences'::regclass
                   and attname = 'wine_types_answer' and not attisdropped) then
    raise exception 'Migración 7.4-B1 no aplicada: falta la migración 20261110000000 (7.2-A).';
  end if;
  if to_regclass('public.recommendation_turns') is not null then
    raise exception 'Migración 7.4-B1 no aplicada: recommendation_turns ya existe.';
  end if;
  if exists (select 1 from pg_attribute
             where attrelid = 'public.wines'::regclass
               and attname = 'tipo' and not attisdropped) then
    raise exception 'Migración 7.4-B1 no aplicada: la columna wines.tipo ya existe.';
  end if;
  if to_regprocedure('public.qt_ai_usage(uuid,timestamptz,timestamptz)') is not null then
    raise exception 'Migración 7.4-B1 no aplicada: qt_ai_usage ya existe.';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. recommendation_sessions.mode: + 'open'
-- -----------------------------------------------------------------------------
alter table public.recommendation_sessions
  drop constraint recommendation_sessions_mode_check;

alter table public.recommendation_sessions
  add constraint recommendation_sessions_mode_check
  check (mode in ('food', 'cellar', 'discovery', 'open'));

comment on column public.recommendation_sessions.mode is
  'Puerta INICIAL de la conversación: cellar, food, discovery, u open si empezó '
  'con texto libre sin puerta. La puerta de cada turno está en recommendation_turns.door.';

-- -----------------------------------------------------------------------------
-- 2. wines.tipo
-- -----------------------------------------------------------------------------
alter table public.wines
  add column tipo text;

alter table public.wines
  add constraint wines_tipo_check
  check (tipo is null or tipo in ('tinto', 'blanco', 'rosado', 'naranjo', 'espumoso'));

comment on column public.wines.tipo is
  'Tipo de vino CONFIRMADO por el usuario (alta, revisión o edición). NULL = no '
  'confirmado. No se deduce de la variedad.';

-- -----------------------------------------------------------------------------
-- 3. recommendation_turns
-- -----------------------------------------------------------------------------
create table public.recommendation_turns (
  id               uuid        not null default gen_random_uuid(),
  session_id       uuid        not null,
  turn_no          integer     not null,
  role             text        not null,
  content          text,
  interpretation   jsonb,
  door             text        not null,
  batch_no         smallint,
  status           text        not null default 'ok',
  error_code       text,
  ai_calls         smallint    not null default 0,
  input_tokens     integer     not null default 0,
  output_tokens    integer     not null default 0,
  cost_usd         numeric(12, 6) not null default 0,
  latency_ms       integer,
  ai_detail        jsonb       not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  constraint recommendation_turns_pkey primary key (id),
  constraint recommendation_turns_turn_key unique (session_id, turn_no),
  constraint recommendation_turns_session_id_fkey foreign key (session_id)
    references public.recommendation_sessions (id) on delete cascade,
  constraint recommendation_turns_turn_no_check check (turn_no >= 1),
  constraint recommendation_turns_role_check check (role in ('user', 'assistant')),
  -- usuario: su texto (hasta 1000 caracteres, el tope de la API);
  -- asistente: resumen de la respuesta (no el texto completo del modelo).
  constraint recommendation_turns_content_check check (
    content is null
    or (role = 'user' and length(btrim(content)) > 0 and length(content) <= 1000)
    or (role = 'assistant' and length(content) <= 4000)
  ),
  constraint recommendation_turns_interpretation_check
    check (interpretation is null or jsonb_typeof(interpretation) = 'object'),
  constraint recommendation_turns_door_check
    check (door in ('food', 'cellar', 'discovery', 'open')),
  constraint recommendation_turns_batch_check
    check (batch_no is null or (role = 'assistant' and batch_no >= 1)),
  constraint recommendation_turns_status_check
    check (status in ('ok', 'degraded', 'error')),
  constraint recommendation_turns_error_code_check
    check (error_code is null or length(error_code) between 1 and 100),
  -- el uso de IA es del turno del asistente
  constraint recommendation_turns_usage_check check (
    ai_calls >= 0 and input_tokens >= 0 and output_tokens >= 0 and cost_usd >= 0
    and (latency_ms is null or latency_ms >= 0)
    and (role = 'assistant' or (ai_calls = 0 and input_tokens = 0 and output_tokens = 0 and cost_usd = 0))
  ),
  constraint recommendation_turns_ai_detail_check
    check (jsonb_typeof(ai_detail) = 'array')
);

comment on table public.recommendation_turns is
  'Turnos de «¿Qué tomo?» (7.4). Append-only. Lo escribe solo el servidor con service_role.';

create index idx_recommendation_turns_session_created
  on public.recommendation_turns using btree (session_id, created_at);

-- Uso de IA: turnos del asistente con al menos una llamada, por fecha.
create index idx_recommendation_turns_ai_created
  on public.recommendation_turns using btree (created_at)
  where role = 'assistant' and ai_calls > 0;

-- created_at lo fija la base; los turnos no se modifican.
create function public.intel_turns_guard()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    return new;
  end if;
  raise exception 'recommendation_turns es append-only: no se modifican turnos'
    using errcode = '42501';
end;
$function$;

create trigger trg_recommendation_turns_guard
  before insert or update on public.recommendation_turns
  for each row execute function public.intel_turns_guard();

alter table public.recommendation_turns enable row level security;

create policy "recommendation_turns: de sesiones propias" on public.recommendation_turns
  for select to authenticated
  using (exists (
    select 1 from public.recommendation_sessions s
    where s.id = recommendation_turns.session_id
      and s.user_id = (select auth.uid())
  ));

revoke all on table public.recommendation_turns from public, anon, authenticated, service_role;
grant select         on table public.recommendation_turns to authenticated;
grant select, insert on table public.recommendation_turns to service_role;

revoke all on function public.intel_turns_guard() from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. qt_ai_usage: agregados para los límites de uso
-- -----------------------------------------------------------------------------
-- SECURITY INVOKER: con service_role (BYPASSRLS) ve todos los turnos, que es
-- lo necesario para el tope global; ningún otro rol puede ejecutarla.
create function public.qt_ai_usage(p_user_id uuid, p_day_start timestamptz, p_month_start timestamptz)
 returns table (user_turns_day bigint, user_turns_month bigint, global_cost_month numeric)
 language sql
 stable
 security invoker
 set search_path to ''
as $function$
  select
    count(*) filter (where s.user_id = p_user_id and t.created_at >= p_day_start),
    count(*) filter (where s.user_id = p_user_id and t.created_at >= p_month_start),
    coalesce(sum(t.cost_usd) filter (where t.created_at >= p_month_start), 0)
  from public.recommendation_turns t
  join public.recommendation_sessions s on s.id = t.session_id
  where t.role = 'assistant'
    and t.ai_calls > 0
    and t.created_at >= least(p_day_start, p_month_start);
$function$;

revoke all on function public.qt_ai_usage(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.qt_ai_usage(uuid, timestamptz, timestamptz) to service_role;

commit;
