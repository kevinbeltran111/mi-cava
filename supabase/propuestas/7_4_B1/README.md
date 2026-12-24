# Etapa 7.4 — B1: propuesta de migración para «¿Qué tomo?» conversacional

**Estado (12/12/2026):**
- **Aplicada en Mi Cava Dev** (`jkplmhgnhiyhemcwyjvx`) el 06/12/2026 como versión `20261201000000`, nombre `etapa7_4_conversacion`, 24 sentencias. El número quedó **definitivo** (aprobado el 06/12).
- **No aplicada en Producción.** Se aplica recién con la publicación final de «¿Qué tomo?», con autorización expresa y el procedimiento de respaldo.
- **Ubicación:** el archivo se movió **sin cambios** a `supabase/migrations/20261201000000_etapa7_4_conversacion.sql`, para que el repositorio refleje el historial de Dev. SHA-256 `b770f381cdf45b9837c77e00cbf480f717c1763f0e724ca37fe6a198d8ee07a8`, idéntico al aplicado en Dev (verificado contra `supabase_migrations.schema_migrations`).
- **La cabecera del SQL sigue diciendo «PROPUESTA. No está en supabase/migrations».** Es intencional: el comentario forma parte de la primera sentencia registrada en Dev, y cambiarlo haría que el archivo dejara de coincidir con lo aplicado. Vale lo que dice este README.
- **Precaución con la CLI de Supabase:** desde una rama que contiene este archivo, un `supabase db push` contra **Producción** propondría aplicar B1 antes de tiempo. No correr la CLI contra Producción sin autorización, y siempre con `--dry-run` primero.

En esta carpeta quedan los archivos de apoyo: reversión, pruebas SQL y compatibilidad.

**Autorización:** «Aclaración A1 y autorización de B1» (27/11/2026). Autoriza **preparar** las tres propuestas. Excluye `catalogo_vinos` y cualquier búsqueda externa.

## Archivos

| Archivo | Qué es |
|---|---|
| `../../migrations/20261201000000_etapa7_4_conversacion.sql` | La migración (transaccional, con guardas). Movida sin cambios desde esta carpeta |
| `revertir_20261201000000.sql` | Reversión manual (no es una migración) |
| `prueba_20261201000000.sql` | 61 pruebas SQL: privilegios, RLS, CHECKs, append-only, `qt_ai_usage`, cascada |
| `compat_seed.sql`, `compat_snapshot.sql` | Filas preexistentes y su huella, para verificar que no cambian |
| `../../tests/run_propuesta_7_4_b1.sh` | Validación completa en una base local descartable |

## Cambios

### 1. `recommendation_turns` (tabla nueva)

Guarda un turno por fila. Es append-only, igual que `recommendation_events`.

| Columna | Contenido |
|---|---|
| `session_id`, `turn_no` | Único por sesión, desde 1. Borrado en cascada con la sesión |
| `role` | `user` o `assistant` |
| `content` | Del usuario: su texto (entre 1 y 1000 caracteres). Del asistente: un resumen (hasta 4000), no el texto completo del modelo |
| `interpretation` | Objeto JSON con la interpretación estructurada validada |
| `door` | Puerta del turno: `cellar`, `food`, `discovery` u `open` |
| `batch_no` | Tanda generada (solo asistente) |
| `status`, `error_code` | `ok`, `degraded` o `error`, y el código (por ejemplo `ia_cuota_usuario_dia`) |
| `ai_calls`, `input_tokens`, `output_tokens`, `cost_usd`, `latency_ms`, `ai_detail` | Uso de IA. Solo en turnos del asistente; en los del usuario el CHECK lo obliga a 0 |
| `created_at` | Lo fija la base |

**Acceso:**
- `authenticated`: solo `SELECT`, y solo de los turnos de sus propias sesiones. Usa la misma policy que items y events.
- `service_role`: `SELECT` e `INSERT`.
- Nadie tiene `UPDATE` ni `DELETE`. Además, un trigger rechaza cualquier `UPDATE`, incluso de `postgres`.

### 2. `recommendation_sessions.mode` admite `open`

- Es la conversación iniciada con texto libre, sin elegir puerta.
- `mode` sigue registrando la **puerta inicial**; la puerta de cada turno va en `recommendation_turns.door`.
- Se cambia solo el CHECK por uno más amplio. Toda fila existente lo cumple y se valida en la misma transacción.

### 3. `wines.tipo` (columna nueva, NULL)

- Valores posibles: `tinto`, `blanco`, `rosado`, `naranjo` y `espumoso`, los mismos de `user_preferences.preferred_wine_types`.
- Solo lo escribe el usuario al confirmar: en el alta, en la revisión o en la edición. **No se rellena ni se deduce de la variedad.** Las filas existentes quedan en NULL.
- La cubren los grants y las policies vigentes de `wines`, sin cambios: el dueño editor o admin la edita y nadie más.
- El `upsert` de edición actual de la app no envía `tipo`, así que lo **conserva** (probado).

### 4. `qt_ai_usage(p_user_id, p_day_start, p_month_start)`

- Devuelve tres valores para los límites de B1 (`api/_ia/uso.js`):
  - turnos del asistente con IA del usuario en el día;
  - ídem en el mes;
  - costo global del mes.
- Es `SECURITY INVOKER` con `search_path` vacío. Solo `service_role` la ejecuta.

## Validación local

`PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run_propuesta_7_4_b1.sh`

El script arma la base solo con las migraciones de `supabase/migrations/` **anteriores a B1**, y aplica B1 una sola vez, por separado. Las posteriores (por ejemplo `20261212000000`, de B2.1) dependen de B1 y no intervienen en esta validación. Antes de empezar verifica el SHA-256 de B1 y que no quede una copia en esta carpeta.

Después verifica, en orden:
1. **Solo cambió lo previsto en los objetos existentes:**
   - baseline: se agregan `wines.tipo` y `wines_tipo_check`;
   - 7.1: cambia el CHECK de `mode` y se agrega la función `intel_turns_guard`.
2. **Pruebas SQL:** 61/61.
3. **Guarda:** re-aplicar la migración aborta.
4. **Reversión:**
   - aborta si hay sesiones `open`;
   - aborta si hay datos y no está la marca;
   - con la marca, el catálogo queda idéntico al previo;
   - el ciclo aplicar → revertir queda limpio.
5. **Compatibilidad:** las filas de vinos, sesiones, ítems y eventos no cambian, y `tipo` queda NULL.

`run_que_tomo_integracion.sh` (y el resto de los scripts de integración) aplica todo `supabase/migrations/`, así que **ya incluye B1**: las 48 pruebas corren con B1 aplicada, igual que Dev. `QT_PROPUESTAS` sigue disponible para otras propuestas, pero rechaza cualquier archivo de `supabase/migrations/`, para no aplicarlo dos veces.

## Aplicación en Producción (NO autorizada todavía)

Cuando se autorice, con la publicación final:
1. Respaldo (`claude/PROCEDIMIENTO_RESPALDO_V3.md`).
2. Aplicar en Supabase con el procedimiento usado en Dev (CLI con `--dry-run` primero), que conserva versión, nombre y sentencias.
3. Verificar con las consultas de huella.

Reversión: `revertir_20261201000000.sql`, más `supabase migration repair --status reverted <número>`.
