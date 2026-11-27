-- =============================================================================
-- REVERSIÓN DE LA PROPUESTA 7.4-B1 (20261201000000, número provisional)
-- =============================================================================
-- NO es una migración. Se ejecuta a mano, solo ante una falla y con
-- autorización, DESPUÉS de volver la app a una versión que no use
-- recommendation_turns, mode 'open', wines.tipo ni qt_ai_usage.
--
-- Quita exactamente lo que agrega la propuesta y restaura el CHECK de mode de
-- 7.1. No toca nada más.
--
-- Datos:
--   * Si hay turnos o vinos con tipo confirmado, borrarlos pierde esos datos:
--     aborta salvo que en la MISMA sesión se haya ejecutado antes
--       set micava.revertir_con_datos = 'si';
--     (decisión explícita, con el respaldo previo a mano).
--   * Si hay sesiones con mode = 'open', aborta SIEMPRE: el CHECK de 7.1 no
--     las admite y esta reversión no cambia ni borra sesiones. Hay que
--     decidir antes qué hacer con ellas (fuera de este script).
-- =============================================================================

begin;

do $$
declare
  turnos bigint;
  tipos bigint;
  abiertas bigint;
begin
  if to_regclass('public.recommendation_turns') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.wines'::regclass and attname = 'tipo' and not attisdropped)
     or to_regprocedure('public.qt_ai_usage(uuid,timestamptz,timestamptz)') is null then
    raise exception 'Reversión no aplicada: la propuesta 7.4-B1 no está aplicada completa.';
  end if;
  select count(*) into abiertas from public.recommendation_sessions where mode = 'open';
  if abiertas > 0 then
    raise exception 'Reversión no aplicada: % sesión(es) con mode = open. El CHECK de 7.1 no las admite; '
      'resolverlas antes (esta reversión no modifica sesiones).', abiertas;
  end if;
  select count(*) into turnos from public.recommendation_turns;
  select count(*) into tipos from public.wines where tipo is not null;
  if (turnos > 0 or tipos > 0) and coalesce(current_setting('micava.revertir_con_datos', true), '') <> 'si' then
    raise exception 'Reversión no aplicada: hay % turno(s) y % vino(s) con tipo confirmado. '
      'Para descartarlos: set micava.revertir_con_datos = ''si''; en la misma sesión.', turnos, tipos;
  end if;
  raise notice 'Reversión 7.4-B1: se descartan % turno(s) y % tipo(s) confirmado(s).', turnos, tipos;
end;
$$;

drop function public.qt_ai_usage(uuid, timestamptz, timestamptz);
drop table public.recommendation_turns;
drop function public.intel_turns_guard();

alter table public.wines drop constraint wines_tipo_check;
alter table public.wines drop column tipo;

alter table public.recommendation_sessions drop constraint recommendation_sessions_mode_check;
alter table public.recommendation_sessions
  add constraint recommendation_sessions_mode_check
  check (mode in ('food', 'cellar', 'discovery'));
comment on column public.recommendation_sessions.mode is null;

commit;
