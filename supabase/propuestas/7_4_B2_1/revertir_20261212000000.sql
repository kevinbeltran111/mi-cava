-- =============================================================================
-- REVERSIÓN DE LA MIGRACIÓN 7.4-B2.1 (20261212000000, qt_registrar_turno)
-- =============================================================================
-- NO es una migración. Se ejecuta a mano, solo ante una falla y con
-- autorización, DESPUÉS de volver la app a una versión que no llame a
-- qt_registrar_turno. Quita únicamente la función: no borra sesiones, turnos
-- ni ítems ya registrados (son datos válidos de las tablas de 7.1 y B1).
-- Después: supabase migration repair --status reverted 20261212000000
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.qt_registrar_turno(jsonb)') is null then
    raise exception 'Reversión 7.4-B2.1: qt_registrar_turno no existe (¿ya revertida?).';
  end if;
end;
$$;

drop function public.qt_registrar_turno(jsonb);

commit;
