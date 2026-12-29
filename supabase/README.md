# Base de datos de Mi Cava (Supabase)

Esta carpeta contiene la definición versionada de la base de datos de Mi Cava y el código de la Edge Function de emails.

```
supabase/
├── migrations/      ← fuente versionada del esquema (baseline + migraciones futuras)
├── tests/           ← validación local sobre una base descartable
├── historico/       ← SQL antiguo, reemplazado. NO EJECUTAR.
└── functions/
    └── send-email/  ← Edge Function del Send Email Hook de Supabase Auth
```

---

## Baseline (punto cero)

El estado de la base de datos de producción al **2026-10-10** está representado por:

| Orden | Archivo | Contenido |
|---|---|---|
| 1 | `migrations/20261010000000_baseline_produccion.sql` | Esquema `public`: tablas, columnas, constraints, foreign keys, índices, funciones, triggers, RLS, policies y privilegios. |
| 2 | `migrations/20261010000001_baseline_storage.sql` | Bucket `etiquetas` y policies de la aplicación sobre `storage.objects`. |

- Se generó a partir de una verificación de solo lectura de los catálogos de producción (PostgreSQL 17.6) y se validó contra esa verificación en una base descartable.
- Representa el **estado vigente**, no la historia de cómo se llegó a él. Las migraciones anteriores al baseline no están versionadas y no se reconstruyeron.
- Reproduce el estado tal cual, incluidos los privilegios. No contiene correcciones ni mejoras.
- **No se aplica sobre producción**, que ya está en este estado. Cada archivo corre en una única transacción y empieza con una guarda que aborta sin cambiar nada si el esquema ya existe.
- Para crear una base nueva equivalente, los dos archivos se aplican **en orden** sobre un proyecto Supabase vacío. Requieren lo que provee Supabase: `auth.users`, `auth.uid()`, el esquema `storage` y los roles `anon`, `authenticated` y `service_role`.

## Regla para cambios futuros

> Todo cambio futuro de base de datos debe quedar representado por una nueva migración versionada. Los archivos de baseline no se modifican. El procedimiento de aplicación de migraciones a producción se define separadamente.

Las migraciones nuevas van en `migrations/`, con un nombre que empiece con un timestamp posterior a `20261010000001`.

### Migraciones posteriores al baseline

| Orden | Archivo | Contenido | Estado en producción |
|---|---|---|---|
| 3 | `migrations/20261025000000_etapa7_modelo_inteligencia.sql` | Etapa 7, Fase 7.1: tablas `user_preferences`, `user_knowledge`, `recommendation_sessions`, `recommendation_items`, `recommendation_events`, `analytics_identity`, con RLS, policies, privilegios y triggers. No modifica objetos del baseline. | Aplicada (historial de migraciones de Producción consultado el 2026-11-09). |
| 4 | `migrations/20261110000000_etapa7_2_onboarding_respuesta_tipos.sql` | Etapa 7.2-A: columna `user_preferences.wine_types_answer` (NULL = sin responder, `skipped`, `no_preference`, `answered`) y su CHECK de coherencia con `preferred_wine_types` / `exploration_open`. Aditiva: no modifica columnas, constraints, policies, privilegios ni filas existentes. | **No aplicada.** |

### Pruebas locales

`tests/run_local.sh` crea una base **descartable** en un PostgreSQL 17 local, aplica `tests/local_shim.sql` (roles, `auth` y `storage` mínimos de Supabase y los default privileges documentados arriba), los baselines sin modificar y las migraciones posteriores, y corre:

- una verificación de que los objetos del baseline quedan idénticos después de las migraciones (`tests/baseline_fingerprint.sql`);
- las pruebas de Etapa 7 (`tests/etapa7_modelo_inteligencia_test.sql`): esquema, privilegios, policies, aislamiento entre usuarios, escritura, integridad y constraints;
- la guarda que impide re-aplicar la migración de Etapa 7.
- Etapa 7.2-A: que la migración solo agregue la columna y el CHECK a los objetos de 7.1 (`tests/etapa7_fingerprint.sql`), sus pruebas (`tests/etapa7_2_onboarding_test.sql`), su guarda de re-aplicación y, en una segunda base descartable, que no altere filas preexistentes de 7.1 en los cuatro estados de onboarding (`tests/etapa7_2_compat_seed.sql`, `tests/etapa7_2_compat_snapshot.sql`).

`tests/run_preferencias_integracion.sh` (Etapa 7.2-A) prueba `src/onboarding/preferencias.js` con el `supabase-js` de la app contra PostgreSQL + PostgREST locales y RLS real (base descartable; requiere `POSTGREST_BIN` y `npm ci`). Las pruebas unitarias de JavaScript corren con `npm test`.

`tests/run_que_tomo_integracion.sh` (Etapa 7.3-A) prueba `api/que-tomo.js` y `api/_que-tomo/` (contexto personal, candidatos, sesiones e items) contra PostgreSQL + PostgREST locales con RLS real y JWT firmados, con los datos sintéticos de `tests/que-tomo/seed.sql` (base descartable; mismos requisitos que la anterior). No agrega migraciones. Desde la Etapa 7.3-B también corre `tests/que-tomo/conocimiento.integracion.test.mjs` (motor de conocimiento personal sobre el contexto real, solo lectura).

`tests/run_onboarding_e2e.sh` (Etapa 7.2-B) corre la app real (build de Vite) en Chrome contra PostgreSQL + PostgREST locales y un gateway de pruebas que imita la URL de Supabase (`tests/onboarding/e2e/gateway.mjs`): usuarios nuevos, existentes, con progreso, viewer y con onboarding completado; errores de red; escritorio y celular. Con `HASTA_71=1` simula una base sin 7.2-A (como un Preview de Vercel, que usa Producción) y verifica que el onboarding queda inerte y no escribe. Requiere `POSTGREST_BIN`, `PLAYWRIGHT_CORE` (instalado fuera del proyecto) y Chrome; base descartable.

`tests/run_magic_link_local.sh` (Etapa 7.2) prueba el flujo completo con autenticación real (GoTrue + Magic Link) sobre una base local con todas las migraciones, sin tocar Producción. Procedimiento: [`PRUEBA_MAGIC_LINK_7_2.md`](PRUEBA_MAGIC_LINK_7_2.md).

`reversion/revertir_20261110000000.sql` revierte 7.2-A (no es una migración; uso manual con autorización). Aborta si hay respuestas guardadas salvo decisión explícita en la sesión; `run_local.sh` prueba que deja los objetos de 7.1 exactamente como antes de 7.2-A.

`tests/run_supabase_local.ps1` y `tests/supabase_local_preflight.sql` siguen fijados a Etapa 7.1 (exigen exactamente tres migraciones): no cubren 7.2-A.

```
PGHOST=<socket o host local> PGPORT=<puerto> PGUSER=postgres ./supabase/tests/run_local.sh
```

El shim **no** es un stack de Supabase: no hay PostgREST, GoTrue ni Storage API, y `postgres` es superusuario. Validar con el shim no equivale a validar sobre `supabase start`. Nunca apuntar estos scripts a un proyecto Supabase real.

### Pruebas sobre Supabase local (`supabase start`)

`tests/run_supabase_local.ps1` (PowerShell, Windows) corre las mismas pruebas contra el contenedor de base del proyecto local de Supabase CLI, **sin** el shim y sin aplicar ni resetear migraciones: usa la base que dejó `supabase start`.

```
powershell -NoProfile -ExecutionPolicy Bypass -File .\supabase\tests\run_supabase_local.ps1
```

- Verifica la branch, que `migrations/` sea idéntico al commit aprobado, que el proyecto no esté vinculado (`supabase/.temp/project-ref`) y que el contenedor `supabase_db_<project_id>` tenga la etiqueta y el puerto esperados. Si algo no coincide, aborta antes de conectarse.
- `tests/supabase_local_preflight.sql` (solo lectura) exige: Supabase real, exactamente las tres migraciones en `supabase_migrations.schema_migrations`, tablas de Etapa 7 vacías, sin esquema `tests` y sin los UUID ficticios.
- **Huella del baseline.** Compara `tests/baseline_fingerprint.sql` con `tests/baseline_fingerprint.expected.txt`, la huella que producen los dos baselines solos sobre PostgreSQL 17.6 + shim. Cada diferencia se clasifica:
  - **AMBIENTAL**: solo dos reglas, que no cambian quién tiene qué privilegio. R1 es el orden de los elementos de una ACL; R2 es el rol que otorgó (*grantor*) cada elemento.
  - **NO EXPLICADA**: cualquier otra diferencia. Impide aprobar la validación hasta analizarla.
  - Además compara la huella **antes y después** de las pruebas en la misma instancia. Cualquier cambio es FALLA.
- `tests/supabase_local_run_tests.sql` ejecuta `tests/etapa7_modelo_inteligencia_test.sql` dentro de una transacción que siempre termina en `ROLLBACK`.
- **Secuencia de alias.** `analytics_alias_seq` no es transaccional:
  - antes de las pruebas, su estado se guarda en un marcador (`%TEMP%\micava_etapa7_secuencia_pendiente_mi-cava.txt`);
  - después se restaura con reintentos y solo se da por restaurada si una lectura posterior lo verifica;
  - recién entonces se borra el marcador.
- **Guarda.** Re-aplicar la migración de Etapa 7 debe abortar. Solo se intenta si las pruebas y la secuencia terminaron OK. Si las pruebas fallan, se ejecutan únicamente la restauración, la huella, el postcheck y la limpieza, y el resultado es **FALLA**.
- Termina con `tests/supabase_local_postcheck.sql` (solo lectura): sin filas ni objetos de prueba, `auth.users` igual que antes y la secuencia en su estado previo.
- El resultado final es `APROBADA` solo si todos los pasos dieron OK.

#### Ejecución interrumpida

Si el runner se corta (ventana cerrada, proceso terminado, Docker detenido) puede quedar el marcador. En ese caso no vuelve a correr las pruebas, y tampoco las corre si encuentra la secuencia consumida con `analytics_identity` vacía. No se asume que la secuencia quedó restaurada sin verificarlo.

1. **Diagnóstico, solo lectura.** Muestra la secuencia, las filas de Etapa 7, los restos de prueba, otras sesiones abiertas, transacciones preparadas y el contenido del marcador:
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File .\supabase\tests\run_supabase_local.ps1 -SoloDiagnostico
   ```
2. **Solo si el diagnóstico muestra todo esto:**
   - las seis tablas de Etapa 7 y `analytics_identity` con 0 filas;
   - sin esquema `tests` ni datos ficticios;
   - ninguna sesión con una transacción de pruebas activa;
   - ninguna transacción preparada.

   Entonces restaurar al valor `secuencia_previa=<last_value>|<is_called>` del marcador:
   ```
   docker exec supabase_db_mi-cava psql -X -h 127.0.0.1 -U postgres -d postgres -At -c "select setval('public.analytics_alias_seq', <last_value>, <is_called>)"
   ```
   Si no hay marcador y la base local nunca tuvo identidades analíticas, el valor inicial es `1` / `false`.
3. **Verificar con una lectura.** Debe coincidir con el valor del marcador:
   ```
   docker exec supabase_db_mi-cava psql -X -h 127.0.0.1 -U postgres -d postgres -At -c "select last_value, is_called from public.analytics_alias_seq"
   ```
4. Recién entonces, borrar el marcador y volver a correr el runner.

Si el diagnóstico muestra otra cosa (filas, esquema `tests`, sesiones activas), no restaurar: guardar la salida para analizarla.

`-AceptarEstadoSecuencia` solo existe para el caso en que el diagnóstico confirme que una secuencia consumida con `analytics_identity` vacía es legítima.

No usa `supabase db push`, `db reset`, `link` ni comandos remotos, y no contiene credenciales. Nunca usarlo con el `project_id` de otro proyecto ni contra Producción.

### Privilegios de tablas nuevas

En el proyecto de producción, las tablas que crea el rol `postgres` en `public` reciben por defecto, para `anon`, `authenticated` y `service_role`, únicamente `TRUNCATE`, `REFERENCES`, `TRIGGER` y `MAINTAIN`, sin `SELECT`, `INSERT`, `UPDATE` ni `DELETE`. Las funciones nuevas solo son ejecutables por `postgres`.

Por eso, cada migración que cree una tabla o función debe otorgar explícitamente los privilegios que necesite, además de sus policies de RLS. Ni la API ni el código de servidor con `service_role` pueden usar una tabla sin esos privilegios. Esto se verificó el 2026-10-10.

---

## Modelo de datos (resumen)

| Tabla | Propósito |
|---|---|
| `profiles` | Perfil 1:1 de cada usuario de Auth. `role` ∈ admin / editor / viewer. |
| `wines` | Identidad del vino (nombre, bodega, varietal, añada, región, lugar, maridaje, foto). El `id` lo genera el cliente. |
| `wine_privado` | Datos privados del vino (precio, stock, favorito). Relación 1:1 con `wines`. |
| `consumos` | Aperturas y experiencias (fecha, puntuación, comentario, comida). |
| `ratings` | Puntaje por persona y vino. Tabla legado. |
| `access_requests` | Solicitudes de acceso a la beta. |
| `role_audit_log` | Registro de cambios de rol. |

Funciones expuestas como RPC: `registrar_consumo`, `admin_list_users`, `admin_set_role`.
Funciones usadas por las policies: `is_admin`, `can_edit`.

El detalle exacto (RLS, policies, privilegios y triggers) está en el archivo de baseline, que es la fuente de verdad versionada.

---

## Lo que no está representado en SQL

Estos elementos son parte del funcionamiento de la aplicación pero no se definen con migraciones. Se configuran en los dashboards de Supabase y de Vercel.

| Elemento | Dónde se configura | Estado al 2026-10-10 |
|---|---|---|
| Registro abierto de usuarios | Supabase → Authentication | Desactivado. El acceso es por invitación. |
| Proveedores de login | Supabase → Authentication | Solo Email (link mágico). |
| Site URL y Redirect URLs | Supabase → Authentication → URL Configuration | Ver [Previews de Vercel y pruebas](#previews-de-vercel-y-pruebas) (actualizado al 2026-12-28). |
| Send Email Hook | Supabase → Authentication → Hooks | Activo, tipo HTTPS, apunta a la Edge Function `send-email`. |
| Edge Function `send-email` | Supabase → Edge Functions | Desplegada desde `functions/send-email/`. "Verify JWT" desactivado: la función valida la firma del webhook. |
| Secrets de la Edge Function | Supabase → Edge Functions → Secrets | `RESEND_API_KEY`, `SEND_EMAIL_HOOK_SECRET`. `SUPABASE_URL` la provee el runtime. |
| Realtime | Supabase → Database → Publications | La publicación `supabase_realtime` no incluye tablas de este esquema. |
| Esquemas administrados por Supabase | Plataforma | `auth`, internos de `storage`, `realtime`, extensiones, roles y default privileges. |
| Datos | — | Usuarios, perfiles, roles asignados, vinos, solicitudes y archivos del bucket no forman parte del versionado. |
| Primer administrador | — | La asignación del rol `admin` es un dato, no esquema. No hay un procedimiento versionado para hacerla. |
| Variables de entorno del frontend y de `/api` | Vercel | Ver `.env.example` en la raíz del repositorio. Alcance por entorno: ver [Previews de Vercel y pruebas](#previews-de-vercel-y-pruebas). |

Cambiar cualquiera de estos elementos no se registra en `migrations/`.

---

## Previews de Vercel y pruebas

Política vigente desde el 2026-12-28 para probar cambios en Preview deployments de Vercel antes de publicarlos en Producción.

### Dos proyectos Supabase

| Proyecto | Lo usan | Datos |
|---|---|---|
| **Mi Cava** (Producción) | Solo el deployment de Producción | Reales |
| **Mi Cava Dev** | Todos los Previews, de cualquier branch | Solo de prueba |

- **No se copian datos reales a Dev.**
- **Dev es una sola base para todas las branches.** Las migraciones de trabajos en paralelo hay que coordinarlas.
- Toda migración se aplica primero en Dev. En Producción, solo con autorización y respaldo.
- Los deployments conservan las variables con las que se construyeron. Los Previews anteriores al 2026-12-28, salvo los de `etapa7-4-b2-conversacion`, se construyeron con la base de Producción: no usarlos.

### Supabase Auth → URL Configuration

**Mi Cava (Producción):**

| Campo | Valor |
|---|---|
| Site URL | `https://www.cavavinos.app` |
| Redirect URLs | `http://localhost:5173` |
| | `https://cavavinos.vercel.app/` |
| | `https://www.cavavinos.com.ar/` |
| | `https://www.cavavinos.app` |

Los Previews no se autorizan en Producción.

**Mi Cava Dev:**

| Campo | Valor |
|---|---|
| Site URL | `http://localhost:3000` |
| Redirect URLs | `https://mi-cava-git-*-cava10.vercel.app` (Previews) |
| | `https://mi-cava-git-etapa7-4-b2-conversacion-cava10.vercel.app` |

El patrón de Preview cubre únicamente la URL de branch de este proyecto de Vercel (`mi-cava-git-<branch>-cava10.vercel.app`). En los patrones de Supabase, `*` no incluye `.` ni `/`, así que el patrón no autoriza:

- las URLs por commit (`mi-cava-<hash>-cava10.vercel.app`);
- otros proyectos del team o de otros teams;
- paths (`…vercel.app/algo`) ni `http://`.

El login por link mágico usa `emailRedirectTo: window.location.origin`, por eso el patrón no lleva path.

No hace falta registrar URLs de Preview específicas por branch.

Las invitaciones de `api/invite-approved-user.js` no envían `redirectTo`: el invitado siempre llega al Site URL del proyecto que envía la invitación.

Dev no tiene el Send Email Hook ni la Edge Function `send-email`: usa el correo integrado de Supabase, que solo entrega a miembros del equipo de la organización.

### Convención de nombres de branch

Máximo **40 caracteres**. Vercel recorta la URL de branch cuando supera los 63 caracteres y, en ese caso, la URL puede dejar de coincidir con el patrón de Supabase.

### Variables de entorno en Vercel

| Variable | Production | Preview |
|---|---|---|
| `VITE_SUPABASE_URL` | Producción | Dev |
| `VITE_SUPABASE_ANON_KEY` | Producción | Dev |
| `SUPABASE_SERVICE_ROLE_KEY` | Producción | Dev |
| `ANTHROPIC_API_KEY` | Sí | **No** |

Cada variable tiene una definición por entorno. **Ninguna credencial de Producción se carga en Preview**, tampoco limitada a una branch.

**Previews sin IA:** la identificación de vinos por foto (`api/identify-wine.js`) falla con "Faltan variables de entorno en el servidor". Es el comportamiento esperado.

**Clave de servicio de Dev:**

- Está disponible en todos los Previews y solo da acceso a Dev.
- Nunca lleva el prefijo `VITE_`: solo la usan las funciones de `/api`.
- El repositorio es público: antes de autorizar el deployment de un PR externo, revisar su código.
- Cambiar variables en Vercel no afecta a los deployments ya construidos. Un Preview que se construyó con secretos los conserva hasta que se elimina el deployment.

### Protección de los Previews

- **Vercel Authentication:** activa para todos los deployments excepto los dominios propios. Solo se puede abrir un Preview estando logueado en Vercel con acceso al team.
- **Fork protection:** activa. Los PRs desde forks requieren autorización para desplegarse. Tiene que seguir activa: el repositorio es público.

### Lo que un Preview no permite validar

- el Send Email Hook y la Edge Function `send-email`: no están en Dev;
- la configuración de Auth de Producción (providers, URLs, plantillas, hooks);
- la identificación de vinos por foto;
- el efecto de una migración sobre los datos reales.

Los cambios de esquema, RLS, policies, privilegios o funciones SQL se prueban en una base local y en Dev antes de pedir autorización para Producción.

### Procedimiento

1. **Branch.** Desde `main` actualizado, con nombre de 40 caracteres o menos.
2. **Preview.** Push. Vercel publica `https://mi-cava-git-<branch>-cava10.vercel.app`. Probar en esa URL, no en la URL por commit, que no está autorizada para el login.
3. **Base.** Confirmar que el Preview use Mi Cava Dev: se ven los vinos de prueba, no los reales.
4. **Prueba.** Pedir el link mágico desde el Preview, con una cuenta propia de prueba. Usar solo datos de prueba.
5. **PR y merge.** Abrir PR hacia `main` y mergear.
6. **Production.** Esperar que el deployment de Producción quede listo (READY).
7. **Smoke test** en `https://www.cavavinos.app`:
   - login por link mágico;
   - listado;
   - alta y borrado de un vino de prueba;
   - el flujo que tocó la tarea.
8. **Limpieza.**
   - Eliminar los Preview deployments de la branch en Vercel.
   - Eliminar la branch en GitHub. El borrado automático de branches al mergear no está activado en el repositorio, así que se hace a mano.

---

## Archivos históricos

`historico/schema.sql` e `historico/migration_roles.sql` fueron el esquema inicial y el sistema de roles. Están **reemplazados por el baseline** y **no deben ejecutarse**: crearían un esquema distinto al de producción. Ver `historico/README.md`.
