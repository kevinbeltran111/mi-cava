# Etapa 7.4 — B2.1: `qt_registrar_turno` (persistencia atómica de la conversación)

**Estado (12/12/2026):**
- La migración está en `supabase/migrations/20261212000000_etapa7_4_registrar_turno.sql`.
- **No está aplicada en ningún Supabase remoto** (ni Dev ni Producción). Aplicarla en Dev requiere autorización expresa, después de validarla en Docker con PostgreSQL 17 y PostgREST.
- Requiere B1 (`20261201000000`).

En esta carpeta quedan los archivos de apoyo:

| Archivo | Qué es |
|---|---|
| `prueba_20261212000000.sql` | Pruebas SQL (privilegios, turno inicial y siguiente, rechazos sin escrituras, todo o nada, viewer, chip, RLS) |
| `revertir_20261212000000.sql` | Reversión manual: quita solo la función (no es una migración) |
| `../../tests/run_migracion_7_4_b2_1.sh` | Validación completa en una base local descartable, con la prueba de concurrencia de dos conexiones |

## Qué hace

`public.qt_registrar_turno(p jsonb) → jsonb` guarda un intercambio de «¿Qué tomo?» en **una sola transacción**:
1. el turno del usuario;
2. el contexto de la sesión, con su revisión;
3. los ítems recomendados, si los hay;
4. el turno del asistente.

Si cualquier paso falla, no queda nada escrito.

**Verificaciones:**
- el perfil existe; un viewer nunca recibe ítems;
- la sesión es del usuario, está activa, es una conversación (`version_contexto = 2`), la revisión es la que leyó el servidor y el último turno no tiene más de 2 horas;
- la fila de la sesión se bloquea (`FOR UPDATE`): de dos pedidos simultáneos sobre la misma revisión, el segundo falla con `qt_turno_en_curso` sin escribir nada;
- la revisión nueva, la tanda y los números de turno los fija la base;
- los ítems son vinos propios (`owned` o `known` con `wine_id`); `new` se rechaza. El trigger de 7.1 rechaza los vinos ajenos.

**Permisos:** `SECURITY INVOKER`, `search_path` vacío, solo `service_role` la ejecuta. No cambia ninguna tabla, columna, policy, grant, trigger ni función existente.

## Validación local

`PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run_migracion_7_4_b2_1.sh`

1. Base con las migraciones anteriores a B2.1 (incluida B1); huellas del baseline y de 7.1 sin cambios después de aplicarla.
2. Pruebas SQL: todas OK.
3. Concurrencia real con dos conexiones: B espera el bloqueo de A y falla con `qt_turno_en_curso`; quedan solo los turnos de A.
4. Guarda (re-aplicar aborta), reversión y ciclo aplicar → revertir limpio.

Además, `run_que_tomo_integracion.sh` aplica todas las migraciones (incluida esta) y corre `tests/que-tomo/turno.integracion.test.mjs` con PostgREST real.

## Aplicación en Dev (NO autorizada todavía)

Con el procedimiento de la CLI usado para B1 (`--dry-run` primero), que conserva versión, nombre y sentencias. Después, verificar en solo lectura la función, sus permisos y los asesores de Supabase.

Reversión: `revertir_20261212000000.sql`, más `supabase migration repair --status reverted 20261212000000`.
