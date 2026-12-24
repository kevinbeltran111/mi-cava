# Mi Cava — Roadmap Maestro
**Versión documental:** 3.3, con adendas verificadas al 23/12/2026 — contrato funcional «¿Qué tomo?» v1.0 y seguimiento de fase 7.4 · **Fecha de corte:** 2026-12-23 · **Responsable de decisiones:** conversación ChatGPT `00 — Roadmap y decisiones de producto`

> Este archivo es un registro de producto y pendientes, no una autorización de implementación. Toda modificación de código, infraestructura, seguridad, datos o despliegue requiere análisis y aprobación separados. La información histórica está en conciliación: «por verificar» no significa «pendiente confirmado».

## Visión y principios
Mi Cava es una biblioteca personal de vinos, no solo un inventario. Permite guardar vinos, mantener stock, abrir botellas propias y registrar experiencias sin stock. Debe aprender de preferencias declaradas, favoritos, puntuaciones y consumos para ofrecer valor personalizado. Evolución: excelente Cava personal → inteligencia personal → Descubrir/social. Producto multiplataforma: web actual; aplicaciones Android e iOS como objetivo estratégico confirmado, sin fecha ni tecnología aprobadas. La Cava y los datos privados no se comparten por defecto. Recomendaciones comerciales futuras deberán distinguirse de las personales.

## Estado por frentes
| Frente | Estado al corte | Conversación |
|---|---|---|
| Etapa 5 — Abrir e historial | Cerrada y probada | 02 |
| Etapa 6 — UX y beta | Beta cerrada activa; validación continua | 03 |
| UX-20 — Guardar / tener / abrir / probar sin stock | Cerrada y en Producción | 03 / 00 |
| Etapa 7 — Inteligencia personal | En desarrollo por subetapas: 7.3 cerrada; 7.4 abierta para primera experiencia visible | 00 / 05.3 / 05.4 |
| Etapa 7.1 — Datos de inteligencia | Migración de modelo de inteligencia registrada como aplicada en Producción en revisión del 09/11/2026; validación y antecedentes documentados; conservar controles pendientes de seguridad por SEC-01 | 05 / 99 |
| Etapa 7.2 — Onboarding | **CERRADA 15/11/2026**. Migración 7.2-A aplicada/verificada; frontend 7.2-B publicado PR #7, merge f729c2f; Preview 14/14, Producción 6/6; monitoreo sin 4xx/5xx (cierre informado por usuario) | 05 |
| Etapa 7.3 — Inteligencia y conocimiento personal | **CERRADA 22/11/2026**. 7.3-A (base autenticada, contexto, candidatos y soporte de sesiones) y 7.3-B (conocimiento personal y evidencias); integración 23/23 Docker Desktop, PR #8, merge `9a804a9`, Producción READY; sin nuevas migraciones; escrituras de inferencias desactivadas | 00 / 05.3; soporte técnico 99 |
| Etapa 7.4 — «¿Qué tomo?» (experiencia integral) | **ABIERTA — contrato v1.0 vigente; B1 validado localmente; B2.2 cerrada en Preview (17/12); B2.3 «Evaluación del encaje» cerrada, validada con IA simulada y publicada en Preview (23/12, `4e1d6b1`); B2.4 «Preguntas enológicas» cerrada con IA simulada y validada en Preview (23/12, `44be026`); B2.5 siguiente bloque pendiente de alcance y autorización, B6 y aceptación integral pendientes; Producción suspendida**. IA real desactivada, Supabase Dev en Preview, sin PR ni merge a `main`. Los QT-01…QT-16 no están aceptados en conjunto | 00 / 05.4; soporte técnico 99 |
| UX-21 — Ajustes de vistas | Cerrada; merge en main y cuatro verificaciones de Producción informadas como OK | 03 / 00 |
| Etapa 7.5 — Alcance histórico de otras puertas | **Antecedente de planificación reemplazado en diseño el 27/11/2026**: las tres puertas se integran funcionalmente en una sola experiencia «¿Qué tomo?»; no implica implementación ni cierre de 7.5. La numeración/alcance técnico futuro queda sujeto al diagnóstico, sin crear un segundo asistente | 00 / 05.4; eventual 05.5 por definir |
| Etapa 8 — Descubrir | **Prioridad estratégica 2 aprobada el 27/11/2026**, luego de validar «¿Qué tomo?»: compartir cavas, selecciones y vinos y descubrir contenidos comunitarios. Diseño de privacidad, permisos e implementación no autorizados | 00 |
| Mobile — Android / iOS | Objetivo estratégico, ejecución sin programar | 00 / 99 |
| Legal, privacidad y marca | Frente paralelo activo | 04 |
| Metodología, infraestructura y seguridad | Frente paralelo activo | 99 |

## Registro central de pendientes
Estados posibles: **pendiente de evaluación**, **por verificar**, **en diseño**, **aprobado**, **en ejecución**, **cerrado**, **descartado**. Prioridad es de *revisión*, no autorización de implementación.

| ID | Tema | Origen | Estado | Prioridad | Dependencia / disparador | Conversación |
|---|---|---|---|---|---|---|
| UX-22 | Personalidad e interacción del onboarding: microinteracciones y respuestas visuales manteniendo elegancia | 7.2-B, validación 15/11/2026 (14/14 funcional) | Pendiente de evaluación; no bloqueó cierre de 7.2 | Media provisional | Feedback de testers | 05 / 03 |
| SEC-01 | Revisar hallazgos preexistentes de seguridad de Supabase/Auth; determinar exposición efectiva y medidas | Revisión previa a publicación 7.2, 15/11/2026 | Pendiente de análisis; sin cambios autorizados | Alta para análisis | Antes de ampliar beta; revisión técnica específica | 99 |
| DATA-01 | Normalización de origen: provincia vs región; Valle de Uco / Uco Valley / Mendoza | Etapas 6 y 7 | Pendiente de evaluación | Media | Cuando filtros o inteligencia requieran origen confiable | 05 / 99 |
| UX-P01 | Imagen principal clickeable para iniciar foto/galería | Feedback beta Etapa 6 | Implementado en código de main: superficie fotográfica abre selector cámara/galería; comportamiento táctil y accesibilidad por validar | Por definir | Verificar en móvil y teclado antes de cierre UX | 03 |
| UX-P02 | Miniatura de fotografía en revisión de datos | Feedback beta Etapa 6 | Implementado en código de main: imagen visible y ampliable en «Revisá los datos»; presentación en dispositivos por validar | Por definir | Prueba visual de alta real | 03 |
| UX-P03 | Navegación «Atrás» en alta de vino | Feedback beta Etapa 6 | Implementado en código de main: botón Atrás entre selección y revisión; conserva foto y borrador; prueba UX por validar | Por definir | Prueba de retroceso y preservación de datos | 03 |
| UX-P04 | Redundancia de «Prefiero cargar a mano» | Feedback beta Etapa 6 | Cambio implementado en main: carga manual solo como recuperación si falla IA; decisión de descubribilidad/accessibilidad por evaluar | Por definir | Validar caminos sin IA y con fallo; no concluir UX cerrada | 03 |
| UX-P05 | Fotografías con varias botellas | Feedback beta Etapa 6 | Implementado tratamiento en código de main: si IA indica múltiples vinos, solicita otra foto sin seleccionar uno arbitrariamente; respuesta de IA no validada aquí | Por definir | Prueba con foto real de varias etiquetas | 03 |
| UX-P06 | Ilustración/ícono de copa y consistencia visual | Feedback beta Etapa 5/6 | En código actual hay íconos Wine/placeholder; juicio de consistencia visual sin verificar | Por definir | Revisión visual con capturas / beta | 03 |
| UX-P07 | Tutorial inicial / globos de ayuda | Ideas Etapa 6 | Idea pendiente de evaluación, no deducir necesidad por existencia de onboarding | Baja provisional | Feedback de testers nuevos; evitar tutorial si no hace falta | 03 |
| UX-P08 | Consistencia de nombre «Mi Cava» vs «Cava Vinos» | Etapa 6 / marca | Pendiente por decisión de arquitectura marcaria M01; no confirmado conflicto en UI actual | Media | Conciliar marca M01 y textos visibles | 04 / 03 |
| UX-P09 | Refresco/loader al regresar a la app | Etapa 6 | Parcialmente abordado en main: recargas posteriores mantienen grilla visible y descartan resultados obsoletos; caso específico volver a pestaña/app sin probar | Por definir | Reproducir retorno a app, foco de pestaña y conectividad | 03 |
| UX-P10 | Historial global de consumos, además del historial por vino | Etapa 5/6 | No se verificó pantalla global; el código confirma «Tus experiencias» por vino; propuesta de historial global pendiente de evaluación | Baja provisional | Feedback y utilidad del acceso global | 03 / 00 |
| UX-P11 | Utilidad y presentación de favoritos, puntuaciones y comentarios | Etapas 5–7 | Capacidades presentes: corazón en ficha/vistas/filtro; promedio de puntuaciones derivado de consumos; experiencias por vino; utilidad con testers sigue en evaluación | Media | Medir uso real, sin cerrar por mera existencia de controles | 05 / 03 |
| PRIV-01 | Privacidad, acceso y posible marca de agua en fotos | Etapa 6 / frente legal | Pendiente de análisis en frente específico | Alta antes de compartir públicamente | Revisión de Storage y futuro Descubrir | 04 / 99 |
| LEG-01 | Términos, privacidad, cookies, tratamiento de imágenes y proveedores | Frente legal | En análisis | Alta antes de apertura amplia | Trabajo jurídico 04 | 04 |
| M01 | Protección de marcas Mi Cava / CavaVinos en Argentina | Frente 04.1 | En análisis; arancel de búsqueda fonética de MI CAVA clase 42 abonado 23/11/2026 (INV-006); búsqueda pendiente de acreditación/resultado; **no confundir búsqueda con solicitud de registro marcario** | Alta estratégica | Acreditación, resultado y evaluación de antecedentes → titular y estrategia de presentación | 04.1 |
| L01 | Estructura jurídica y titularidad de activos | Frente 04 | Futuro según secuencia aprobada | Media | Tras avance M01 | 04 |
| SOC-01 | Descubrir, Cavas compartidas, visibilidad y rol viewer | Roadmap; decisión estratégica 27/11/2026 | Prioridad estratégica 2 aprobada; desarrollo no autorizado. Compartir cavas completas, selecciones y vinos individuales; explorar lo compartido por la comunidad | Alta estratégica para diseño futuro | Después de validar «¿Qué tomo?»; definir privacidad, visibilidad, permisos y experiencia | 00 / 04 / 99 |
| MOB-01 | Aplicación móvil Android e iOS | Visión del producto | Objetivo confirmado; no iniciado | Estratégica, ejecución sin fecha | Evaluar momento tras validar producto | 00 / 99 |
| COM-01 | Recomendaciones de compra, bodegas/vinotecas y posible monetización | Visión Etapa 7+ | Futuro, sin autorización comercial | Por definir | Confianza, calidad del recomendador y separación de patrocinio | 00 / 05 |
| TECH-01 | Conciliar documentación, migraciones y baseline técnico | Auditoría histórica de octubre 2026 | **Parcialmente resuelto**: baseline SQL de Producción documentado e integrado en PR #1; resto de hallazgos históricos por verificar | Alta de gobernanza | Contrastar observaciones de 10/10 con versiones y pruebas actuales; SEC-01 por separado | 99 |
| QA-AUTO-01 | Evaluar automatización de pruebas visuales y funcionales con Claude (Claude in Chrome, `agent-browser`, Playwright) | Auditoría de skills y herramientas, conversación 99 (13/12/2026) | **Pendiente / en pausa**. No instalar Claude in Chrome ni `agent-browser`; no cambiar infraestructura ni entornos de prueba | **Baja** | Retomar solo si la carga de pruebas manuales es significativa o si se dispone de entorno de pruebas suficientemente aislado; Preview actual puede acceder a Supabase Producción | 99 — Desarrollo, herramientas y forma de trabajo |

**QA-AUTO-01 — Diagnóstico y decisión documentados (13/12/2026).** Mejora de metodología/herramientas, **no funcionalidad de Mi Cava**. Según auditoría informada desde 99: Claude dispone de Chrome y Playwright 1.63; `agent-browser` (Vercel Labs) no está instalado y no soluciona las restricciones de acceso actuales; Claude in Chrome podría utilizar sesiones del usuario, pero solicita permisos amplios de navegador. Los Previews pueden utilizar la base Supabase de Producción, y magic link junto con protección de Vercel limitan la autonomía de navegación. **Decisión:** el beneficio actual no justifica instalaciones ni nueva configuración. Sin autorización para instalar herramientas, conectar sesiones, modificar credenciales, infraestructura, código o datos. **Reevaluar** solo con carga manual relevante o entorno aislado y seguro. Este diagnóstico es histórico del informe de 99, no una verificación independiente de versiones actuales. Para el Centro de Proyecto: incorporar como **alta pendiente** con ID `QA-AUTO-01`, nunca marcar persistido en D1 hasta importar, comparar y confirmar; conservar los 27 IDs históricos y registrar este nuevo pin aparte.

**SEC-01 — detalle de referencia:** (1) ocho funciones SECURITY DEFINER del baseline con ejecución reportada por anon/authenticated; (2) RLS sin policies en `analytics_identity`; (3) protección de contraseñas filtradas de Supabase Auth desactivada. Son hallazgos reportados, no vulnerabilidades confirmadas. No publicar detalles adicionales de explotación en este repositorio público. Revisar permisos, flujos, exposición y severidad antes de decidir cambios.

## Decisiones de Etapa 7 que NO deben perderse
- Perfil declarado + perfil aprendido + contexto actual; favorito y puntuaciones explícitas son señales fuertes; tener stock o registrar un vino no demuestra gusto.
- Onboarding de preferencias visual, breve y no excluyente; tipos, cepas, nivel de conocimiento. Bodegas fue una idea inicial y quedó postergada del onboarding 7.2.
- Preferencias de tipo priorizan el orden de cepas, no excluyen variedades. Selecciones persistentes al expandir/contraer.
- No confundir precio histórico con presupuesto explícito; el origen/región requiere normalización.
- `¿Qué tomo?`: situación + gustos + Cava/historial + conocimiento de vinos; distinguir lo tengo, lo tomé/conozco y lo nuevo.
- Persistir hechos/señales originales y derivar métricas reconstruibles; inferencias respaldadas por evidencia. Mi Cava administra la memoria personal, no el modelo externo.
- Recomendación independiente; contenido patrocinado futuro claramente distinguido.

## Reglas de mantenimiento
1. Cada nuevo PIN se incorpora con ID, descripción, origen, estado, prioridad, dependencia/disparador y conversación responsable. No inventar fechas ni cierres.
2. Al comenzar una etapa, revisar sus PINs; al cerrarla, reconciliar lo implementado, descartado y diferido con evidencia.
3. «Por verificar» obliga a comprobar estado actual antes de planificar trabajo; un informe antiguo no prevalece sobre producción actual.
4. Toda propuesta de ejecución requiere autorización separada. **Este documento no autoriza implementación ni despliegue.**
5. Actualizar este archivo mediante cambios documentales revisables; mantener historia de cambios en Git.
6. Los puntos históricos aún no recuperados se agregan cuando se obtenga evidencia; no se borran ideas por no recordarlas hoy.

## Próxima conciliación
Auditar conversaciones 02, 03, 04, 05 y 99, contrastar cada PIN con el estado actual, detectar duplicados, y confirmar responsables y disparadores. No alterar código ni base de datos como parte de esa conciliación.

## Conciliación histórica — pasada 1 (15/11/2026)
**Confirmaciones procedentes de informes del usuario:** UX-20 cerrada y en Producción; UX-21 mergeada a `main` con cuatro comprobaciones de Producción satisfactorias; Etapa 7.2-B validada funcionalmente 14/14 (sin inferir publicación). Ninguno de esos hitos autoriza nuevos cambios.

**Pendientes confirmados:** UX-22 (evaluación UX con testers), SEC-01 (análisis de riesgo previo a ampliación de beta), DATA-01 (normalización de origen para usos futuros), MOB-01 (objetivo estratégico), M01 y frentes legales según secuencia. Los otros ítems «por verificar» no se convierten en bugs activos por figurar en esta lista.

**Aclaración sobre onboarding:** La idea inicial de preguntar bodegas no debe confundirse con una decisión vigente de 7.2: se descartó del onboarding inicial y se conserva como evolución posible del perfil. La selección de tipos prioriza el orden de cepas, no excluye otras. La pregunta de nivel de conocimiento sí integra el diseño de 7.2.

**Fuentes y límites de esta pasada:** conversaciones y decisiones disponibles en el Proyecto; archivo maestro en esta rama; consulta a issues/PRs del repositorio sin resultados adicionales para la búsqueda efectuada. No se ha inspeccionado exhaustivamente todo el historial de Git ni comprobado manualmente cada pantalla de Producción. Se requiere una segunda pasada sobre artefactos y cierres específicos de los chats 02/03/05/99 antes de declarar el inventario completo.

**Regla de cierre:** el registro de un hito informado como cerrado conserva su fuente (confirmación del usuario). El estado de despliegue de otro hito no se deduce por proximidad de fecha o etapa.

## Conciliación histórica — pasada 2 (15/11/2026)
**Evidencia adicional de GitHub:**
- Merge `195aa8c`: UX-21, vistas de biblioteca (tarjetas, cuadrícula compacta, lista compacta); coincide con la confirmación del usuario de las cuatro pruebas en Producción.
- Commit `b798e41`: 7.2-A, persistencia del onboarding con marca temporal resuelta en PostgreSQL, sin reloj del dispositivo.
- Commit `4deafef`: 7.2-B, cinco pantallas (bienvenida, tipos, variedades, conocimiento y cierre), invitación discreta y «Mis preferencias»; incluye pruebas E2E.
- Commit `81ae9ce`: ajustes de 7.2-B, expansión de variedades con selección estable, descripciones de conocimiento, transiciones breves y progreso de tres preguntas.
- Commit `9bb9064`: corrección de duplicación/séptima variedad sugerida y pruebas adicionales de integración.
- Merge `f729c2f`: integración de Etapa 7.2 (datos + interfaz) en `main`.

**Regla de interpretación:** merge a `main` no equivale a despliegue de Producción. La publicación de 7.2 requiere confirmación por despliegue y/o pruebas en dominio productivo. Los commits no acreditan por sí solos la resolución de los PINs históricos de Etapa 6. UX-22 se mantiene pendiente aunque 7.2-B ya incluya microtransiciones.

**Conciliación pendiente:** validar estado de UX-P01 a UX-P11 con reportes de cierre y experiencia real; revisar si TECH-01 fue mitigado por la documentación y migraciones nuevas; completar antecedentes jurídicos de 04. No reabrir nada por inferencia.

## Hito de cierre — Etapa 7.2 (15/11/2026)
**Estado: CERRADA, publicada y validada en Producción, según acta de cierre aportada por el usuario al chat 00.**
- Migración 7.2-A aplicada y verificada.
- Frontend 7.2-B publicado mediante PR #7; merge `f729c2f`.
- Preview: 14/14 pruebas satisfactorias.
- Producción: 6/6 pruebas satisfactorias.
- Monitoreo posterior: sin errores HTTP 4xx/5xx.
- Documento de cierre citado: `claude/PLAN_PUBLICACION_7_2.md`, sección 10. **No localizado en la ruta de `main` durante esta actualización; referencia documental por verificar, sin poner en duda el cierre comunicado.**
- UX-22 y SEC-01 ya constan en el registro central; se conservan sin duplicados y sin autorización de ejecución.

### Pendientes residuales del cierre (no bloqueantes; estado específico por verificar)
| ID | Asunto | Estado | Prioridad de revisión | Disparador | Responsable |
|---|---|---|---|---|---|
| QA-72-IOS | Pruebas específicas Safari/iOS | Pendiente de verificar alcance y resultado | Media provisional | Antes de dar por cubierta compatibilidad iOS / móvil | 05 / 99 |
| QA-72-RESEND | Pruebas específicas de Resend | Pendiente de verificar alcance y resultado | Media provisional | Antes de ampliar acceso y depender del flujo de emails | 99 |
| QA-72-WSL | Pruebas específicas Windows/WSL | Pendiente de verificar alcance y resultado | Baja provisional | Próxima revisión del entorno de desarrollo | 99 |
| OPS-72-RESTORE | Restauración v3.1 | Pendiente de verificar procedimiento, alcance y evidencia | Alta provisional por posible continuidad operativa; no implica riesgo confirmado | Antes de depender de recuperación ante incidentes | 99 |
| GIT-72-CLEAN | Limpieza opcional de rama GitHub 7.2 | Opcional; no autorizada | Baja | Tras confirmar que no quedan referencias útiles | 99 |

**Estos cinco identificadores son entradas de seguimiento documental, no defectos confirmados ni tareas aprobadas.** Sus detalles técnicos deberán contrastarse con el acta de cierre.

### Próxima prioridad de producto
Con 7.2 cerrada, el foco funcional de Etapa 7 pasa al diseño y desarrollo controlado de **«¿Qué tomo?»** en conversación 05. Antes de implementar: precisar alcance v1, puertas de entrada, contexto personal mínimo, candidatos y reglas de ranking, UX de recomendaciones, observabilidad, pruebas y resguardos de datos. La revisión SEC-01 se prioriza antes de ampliar la beta, en paralelo y sin autorizar cambios. No reabrir 7.2 por UX-22 salvo decisión posterior.

## Hito de cierre — Etapa 7.3 (22/11/2026)
**Estado: CERRADA. Validada, integrada en `main`, desplegada en Producción y documentada.** Responsable de ejecución: **05.3 — Etapa 7.3 · Inteligencia y conocimiento personal**; seguimiento de hito: **00**; cuestiones técnicas transversales: **99**.

- **7.3-A — Base técnica de «¿Qué tomo?»**: endpoint autenticado, lectura de contexto personal, recuperación de candidatos y base para registrar sesiones y recomendaciones.
- **7.3-B — Motor de conocimiento personal**: organiza preferencias y señales de la cava, reconstruye evidencias y distingue hechos explícitos, inferencias, restricciones persistentes y temporales.
- **Control vigente**: las escrituras de inferencias siguen desactivadas; no activar por inferencia de este cierre.
- **Validación comunicada**: 23/23 pruebas de integración aprobadas con Docker Desktop, 17 de A y 6 de B; aislamiento de usuarios con RLS y verificación de ausencia de escrituras en `user_knowledge`.
- **Integración**: [PR #8](https://github.com/kevinbeltran111/mi-cava/pull/8), merge `9a804a9` en `main` (merge confirmado en GitHub).
- **Producción**: [deployment de Vercel](https://vercel.com/cava10/mi-cava/F5FUjTy4xoJSSssw12EjdhU9B31m) comunicado como **READY** y con el código validado. Publicación sin nuevas migraciones.
- **Documentación**: procedimiento de integración Docker actualizado con ruta efectiva Windows, corrida aprobada y referencias a PR/deployment, según cierre de 05.3.
- **Límite de validación**: las pruebas con cuentas reales en Producción **no** formaron parte de la validación 7.3; no registrarlas como aprobadas.
- **Limpieza de rama**: opcional, no bloquea el cierre; no se ordena borrado.
- **Pendientes existentes**: `SEC-01` sigue pendiente de análisis antes de ampliar beta; `TECH-01` conserva su verificación histórica. No duplicar.

## Apertura — Etapa 7.4 · «Elegir de mi cava» (22/11/2026)
**Estado: ABIERTA. Primera experiencia visible de «¿Qué tomo?»; publicación NO autorizada.** Responsable: **05.4 — Etapa 7.4 · Elegir de mi cava**; gobernanza: **00**; soporte técnico según corresponda: **99**.

**Decisión de producto aprobada:** al entrar, recomendar directamente entre **vinos con stock**, con **una opción principal y hasta dos alternativas**. El usuario podrá **refinar o corregir después**. La **medición comienza en 7.4**.

**Antecedente de alcance (22/11/2026; posteriormente revisado el 27/11/2026):** «Acompañar una comida» y «Quiero que me sorprendas» estaban reservados para 7.5. El **Contrato funcional v1.0** consolidó ambas puertas junto con «Elegir de mi cava» como una experiencia conversacional única. Se conserva la decisión histórica para trazabilidad, pero **ya no rige como separación funcional de asistentes**. El nuevo alcance no autoriza desarrollo ni publicación.

La apertura no habilita desplegar, crear migraciones ni activar escrituras de inferencias. Se requiere autorización separada para toda implementación/publicación que la necesite.

## HITO 7.4 — Contrato funcional integral de «¿Qué tomo?» v1.0 consolidado (27/11/2026)

**Tipo:** hito de **diseño funcional**, no cierre de Etapa 7.4. **Frente:** 05 — Inteligencia y recomendaciones. **Responsabilidad:** 05.4 (diseño y continuidad) / 00 (gobernanza), soporte técnico 99 según diagnóstico. **Estado de etapa:** ABIERTA. **Publicación:** EXPRESAMENTE SUSPENDIDA.

**Entregable y fuente primaria:** «Contrato funcional de ¿Qué tomo? — Versión 1.0 (27/11/2026)», redactado en la conversación de diseño de «¿Qué tomo?» del proyecto Mi Cava. Este apartado **solo registra el hito y las decisiones**: no sustituye el contrato íntegro, que debe mantenerse accesible y enlazarse cuando se disponga de su referencia estable. Su contenido informado cubre objetivo y valor diferencial; arquitectura de experiencia única; interpretación de intenciones libres; reglas para preguntar/recomendar; presentación de recomendación; refinamiento; comportamiento de las tres puertas; memoria y conocimiento personal; consultas enológicas; cierre/acciones; excepciones; reutilización técnica; criterios de cierre/publicación y **16 casos de aceptación, QT-01 a QT-16**. No inventar el texto individual de esos casos a partir de este resumen.

**Hito alcanzado:** consolidación funcional de «¿Qué tomo?» en **una experiencia conversacional** con tres puertas opcionales: **«Elegir de mi cava»**, **«Acompañar una comida»** y **«Quiero que me sorprendas»**.

### Decisiones funcionales aprobadas (27/11/2026; no reabrir sin justificación técnica concreta)
1. «¿Qué tomo?» es una única experiencia, no tres asistentes independientes.
2. La conversación libre está disponible desde el primer momento.
3. Las tres puertas son accesos rápidos opcionales.
4. Se prioriza lo que el usuario quiere tomar, no únicamente sus restricciones.
5. Mi Cava recomienda enseguida cuando tiene información suficiente y pregunta solo cuando hace falta.
6. La recomendación principal puede acompañarse de hasta dos alternativas.
7. El usuario puede refinar libremente, sin perder el contexto.
8. Se combinan conocimiento enológico y datos personales reales, sin inventar información.
9. El asistente también puede responder consultas enológicas que no impliquen recomendar una botella.
10. La personalización debe aportar valor real frente a respuestas genéricas de asistentes generalistas.
11. Reutilizar la base técnica ya desarrollada en 7.3 y 7.4; evitar reconstruir el recomendador.
12. **No publicar** hasta diseñar, implementar y probar satisfactoriamente la experiencia completa y obtener autorización expresa.

### Antecedente y alcance de la transición
- **Preview técnico 7.4:** las dos pruebas con la cuenta con vinos cargados y los caminos técnicos revisados se informaron satisfactorios; preservar implementaciones, commits, pruebas y evidencias históricas, **sin declararlos validación de la nueva experiencia integral**.
- **Motivo del cambio:** la UX se percibió como formulario cerrado, excesivamente centrado en opciones negativas y sin conversación libre real. Se mantiene la base técnica, cambiando el enfoque de interfaz e interacción.
- **7.5 histórico:** las dos puertas adicionales se habían postergado a 7.5; esta separación queda superada **en diseño funcional**, no borrada del historial ni automáticamente resuelta en código.
- **Publicación:** incluso una autorización anterior, posteriormente dejada en pausa, **no habilita desplegar** la nueva experiencia; será necesaria una nueva autorización expresa luego de aceptación integrada.

### Seguimiento de fase y trazabilidad (no sumar a los 27 pins existentes)
| Seguimiento | Estado al 27/11/2026 | Evidencia / criterio de avance | Responsable |
|---|---|---|---|
| CF-QT-10 — Contrato funcional v1.0 | **Consolidado como diseño** | Texto íntegro en conversación de diseño; pendiente enlazar fuente/archivo estable | 05.4 / 00 |
| DG-QT-10 — Diagnóstico de brechas 7.3/7.4 | **Preparado como antecedente técnico; cotejo con contrato integral pendiente** | Diagnóstico anterior realizado sobre `b93cbb9`; no confundirlo con validación de los bloques conversacionales B1–B6 | 05.4 / 99 |
| DEV-QT-10 — Implementación integral | **B1 validado localmente; B2.2, B2.3 y B2.4 cerrados en Preview; B2.5 pendiente de definición/autorización, B6 y restantes abiertos** | Rama `etapa7-4-b2-conversacion`: B2.2 `450f321`; B2.3 `4e1d6b1`; B2.4 `44be026`, Preview `dpl_6TMJduokM4RZb4D8p8LAqQ8UJDKo` en Supabase Dev con IA real apagada; sin PR, merge ni Producción | 05.4 / 99 |
| QA-QT-10 — Aceptación QT-01…QT-16 | **Pendiente de aceptación integral; QT-12 en B2.3 y QT-10/QT-11 en B2.4 probados con IA simulada** | Completar corpus y rúbrica con IA real en B6; pruebas con dobles de B2.3/B2.4 no acreditan calidad, latencia, costos ni robustez del modelo real | 05.4 / 00 |
| PUB-QT-10 — Publicación Producción | **Suspendida; no autorizada** | Evaluar experiencia completa y pruebas; nueva autorización expresa | 00 |

**Regla de transición:** el siguiente paso es **recibir y revisar el diagnóstico** antes de decidir arquitectura o implementación. El diagnóstico no reabre decisiones funcionales cerradas sin causa técnica específica; tampoco constituye aprobación de cambios de código, Supabase, migraciones o Producción.

**Cadena de evidencia exigida:** contrato v1.0 íntegro → diagnóstico de brechas versionado → autorización por bloques → implementación y pruebas → evidencia de aceptación **QT-01…QT-16** → decisión de publicación. Registrar enlaces/commits/runs cuando existan; no declarar realizados los pasos pendientes.

## DECISIÓN ESTRATÉGICA — Secuencia de prioridades posteriores a Etapa 7.4 (27/11/2026)

**Tipo:** decisión estratégica aprobada, no hito de implementación. **Fuente declarada por el usuario:** `RESUMEN_ROADMAP_MAESTRO_7_4_ALCANCE.md` preparado por Claude, más decisiones posteriores sobre migraciones y alcance. **Responsable:** 00 / 05.4. Conservar el contrato v1.0 y las pruebas históricas anteriores.

| Orden | Prioridad aprobada | Alcance y límite | Estado |
|---|---|---|---|
| 1 | **Completar «¿Qué tomo?»** | Experiencia conversacional única con tres puertas (Elegir de mi cava, Acompañar una comida, Quiero que me sorprendas); personalización, maridajes, conocimiento enológico y descubrimiento fuera de la cava por estilos, variedades y regiones. **Excluye** búsquedas web, precios comerciales, stock en tiendas y catálogo externo curado | Plan conversacional B1–B6: B1 local, B2.2 (17/12), B2.3 y B2.4 (23/12) cerradas y validadas en Preview; B2.3/B2.4 con IA simulada, sin IA real. Resto pendiente. La versión estructurada anterior no se publicó en Producción |
| 2 | **Descubrir y compartir cavas** | Compartir cavas completas, selecciones y vinos individuales; explorar contenidos compartidos y descubrir etiquetas mediante la comunidad. Responde a solicitudes recurrentes de testers según la decisión comunicada | Prioridad aprobada; **implementación no autorizada**. Requiere diseño de privacidad, visibilidad, permisos y experiencia. Vincular con `SOC-01`, `PRIV-01` y `LEG-01`, sin nuevos pins duplicados |
| 3 | **Evaluación posterior de búsqueda web** | Antes de integrar búsqueda externa, realizar **20–30 consultas reales** y medir precisión, fuentes, actualidad, latencia, costos y valor incremental | **Postergada deliberadamente, no descartada**. No existe autorización de integración |

**Decisiones técnicas complementarias, válidas desde el 27/11/2026:**
- Se autoriza **preparar y validar localmente** propuestas de migración para turnos conversacionales, conversaciones sin puerta inicial y tipo de vino. **No aplicar migraciones remotas** sin aprobación específica.
- No construir catálogo curado externo; la búsqueda web futura queda separada de la experiencia inicial.
- Los usuarios `viewer` podrán acceder a conocimiento enológico y descubrimiento por estilos como **objetivo funcional futuro**, sujeto a permisos y privacidad; no declarar acceso ya implementado.
- «Guardar» una botella en conversación significa **excluirla temporalmente en la sesión**; una reserva persistente exige acción explícita.
- **No** habilitar aprendizaje persistente desde el chat; mantener apagadas las escrituras de inferencias hasta decisión separada.
- Mantener bajo seguimiento los riesgos de seguridad, privacidad y permisos ya representados en `SEC-01`, `PRIV-01` y `LEG-01`. Esta decisión no autoriza cambios de producto, base de datos o Producción.

## HITO TÉCNICO 7.4 — Cierre de B1 «Fundaciones» del plan conversacional (28/11/2026)

**Estado: COMPLETADO Y VALIDADO LOCALMENTE.** Es cierre de un bloque técnico, **no cierre de Etapa 7.4** y no acredita publicación. **Fuente:** informe de cierre B1 aportado por el usuario en conversación 00. **Rama local:** `etapa7-4-b1-fundaciones` sobre `b93cbb9`. **Commits locales declarados:** `689a823`, `3bbdb59`, `497b89a`. No se informa push, merge ni deploy.

**Entregables reportados:**
- Cliente de IA con límites y degradación, **apagado por defecto**.
- Corpus de aceptación QT-01…QT-16, invariantes y arnés de evaluación; su existencia **no implica que los 16 casos hayan sido aceptados** en una experiencia integral.
- Propuesta de migración local: `recommendation_turns`, `mode = open`, `wines.tipo` y controles de uso. **Ninguna migración aplicada en Supabase remoto**.

**Evidencia de validación comunicada:**

| Prueba | Resultado informado |
|---|---|
| Unitarias | **274 aprobadas; 0 fallidas** |
| Integración | **48/48**, sin y con propuesta |
| SQL | **61/61** |
| Docker / PostgreSQL 17 | **Código de salida 0** |
| Evidencia local | `resultados\\20261128-095017` |

**Situación por bloques:** B1 cerrado técnicamente solo en local; **B2, B3, B4, B5 y B6 pendientes, sin autorización de implementación**. El contrato funcional integral v1.0 continúa vigente y la decisión es publicar **una única experiencia completa**, tras pruebas y aprobación expresa. La publicación de «¿Qué tomo?» sigue **suspendida**. Los bloques B1–B6 de esta etapa conversacional **no son** los bloques B1–B3 del recomendador estructurado anterior.

### Decisiones abiertas antes de B2

| Asunto | Estado / condición |
|---|---|
| Base de datos para Preview | Definir estrategia aislada y segura, sin riesgos sobre Producción |
| Modelos y precios de IA | Evaluar modelos, costos vigentes y elección justificada |
| Límites y presupuesto | Definir topes de uso, consumo y mecanismos de protección |
| Credenciales | Configuración segura y separación por entornos |
| Privacidad y uso de IA | Evaluar aviso al usuario, tratamiento de datos y permisos; vincular con `PRIV-01`, `LEG-01` y `SEC-01` |
| Respaldo Git | Decidir publicación de la rama local B1, **sin presumir push ya realizado** |
| `SalidaTurno` y viewers | Revisar contrato de salida y permisos antes de habilitar funciones |

**Próximo control:** revisar y resolver las decisiones abiertas; **no iniciar B2 por el mero registro de este hito**. No se autorizan modificaciones de código, migraciones remotas, merge, despliegues ni alteración de etapas futuras como consecuencia documental de esta sección.

## HITO 7.4 — Cierre formal B2.2 · Interfaz conversacional «¿Qué tomo?» (17/12/2026)

**Estado: CERRADA Y VALIDADA EN PREVIEW (no Producción).** Corresponde a un subbloque del B2 conversacional y **no cierra Etapa 7.4**, ni habilita B2.3, B2.4, B2.5, B3–B6 o despliegue productivo. Fuente: `CIERRE_7_4_B2_2_RESUMEN_ROADMAP.md` remitido por el usuario y documento técnico `claude/B2_2_7_4_PENDIENTES.md`; el informe comunica validación final del usuario el 17/12/2026.

**Trazabilidad:** rama `etapa7-4-b2-conversacion`, commit validado `450f321`; Preview `dpl_GVGFHosLaoftdUTQdJ3VipvnTci6` conectado a **Supabase Dev** (`jkplmhgnhiyhemcwyjvx`). `main` continuaba en `9a804a9` y Producción en `dpl_F5FUjTy4xoJSSssw12EjdhU9B31m`, según el reporte de cierre. **Sin Pull Request, merge ni cambios en Producción.** La migración `20261212000000` corresponde a **B2.1**, aplicada solo en Dev; B2.2 no creó migraciones.

### Hitos técnicos y decisiones preservadas

1. Interfaz conversacional sobre el contrato del turno de B2.1: `7ef3933`. Correcciones de sugerencia, respuesta fija P1 y teclado: `de31513`.
2. Dos intentos no satisfactorios de adaptación a iPhone (`de31513`, `900acdf`); se diagnosticaron antes de volver a implementar. Prototipos aislados A/B: `3624b6c`, con **alternativa A validada por el usuario**.
3. Alternativa A aplicada a la app: `b83d35f`. En móvil la conversación se comporta como página, el encabezado y el campo son `position: sticky`, sin JS corrector de posición, alturas o gestos; escritorio mantiene presentación centrada. **Conservar esta estructura; cambios nuevos requieren justificación y autorización**.
4. Cierre `450f321`: retirada de prototipos de la compilación y supresión de `aria-modal` en «¿Qué tomo?» para evitar un riesgo de navegación hacia la ficha del vino en VoiceOver. **Mitigación puntual, no auditoría integral de accesibilidad**.
5. Reglas de experiencia informadas: entrada directa a «¿Qué tomo?»; sugerencia «Elegir de mi cava» solo hasta la primera recomendación; conversación inactiva por 2 horas pasa a consulta histórica; texto fijo explícito mientras no esté operativa la IA. No interpretar esos textos como recomendaciones generadas por el modelo.
6. Método ratificado: ante fallas de interacción en dispositivo real, preferir diagnóstico y prototipos aislados a implementar reiteradamente sin evidencia.

### Validaciones del cierre (según informe de Claude y pruebas manuales comunicadas)

| Validación | Resultado |
|---|---|
| Unitarias | **320 aprobadas, 0 fallidas** (el informe técnico registra también pruebas dependientes de base omitidas en el pase local) |
| E2E Chrome móvil y escritorio | **19/19** |
| Integración con PostgREST/RLS | **60/60** |
| Migraciones/pruebas B2.1 y B1 en Docker PostgreSQL 17 | **43/43** y **61/61** |
| Docker en equipo del usuario | `resultados\\20261213-163358` y `resultados\\20261217-210328`, código **0** |
| Preview | Commit `450f321`, Supabase Dev y retirada de prototipos comprobados |
| Manual Safari/iPhone | **4/4** |
| Manual VoiceOver/iPhone | **3/3** |

**Referencias existentes:** `src/que-tomo/QueTomo.jsx`, `src/que-tomo/conversacion.js`, `src/que-tomo/conversacionDatos.js`, `src/App.jsx`, `api/_que-tomo/turno.js`; pruebas en `tests/que-tomo/e2e/que_tomo.e2e.mjs`, `tests/que-tomo/conversacion.integracion.test.mjs` y `supabase/tests/run_que_tomo_e2e_local.sh`.

### Pendientes diferenciados (sin duplicar pins ni autorizar correcciones)

- **Accesibilidad/UX no bloqueantes de B2.2:** revisar semántica de `role="dialog"` en móvil, Escape y retorno/retención de foco en escritorio junto con otras ventanas, ausencia de `h1` en vista móvil, zoom, `touch-action`, `autocomplete`, `aria-modal` de bienvenida y auditoría integral. Hallazgos a evaluar, **no defectos generalizados confirmados**. Vincular con seguimiento UX de Etapa 6 y QA futura cuando corresponda; no cerrar los pins existentes por analogía.
- **Pruebas de otros dispositivos:** Android, iPad y otros lectores de pantalla siguen pendientes de cobertura; ubicar su validación en B6 y relacionar con `QA-72-IOS` solo cuando coincida el alcance. Safari/iPhone + VoiceOver 7/7 **no** acredita esos dispositivos.
- **Bloques posteriores:** riesgo residual de mensaje duplicado con confirmación tardía tras corte de conexión → seguimiento B2.5; resolver destino del E2E de la pantalla estructurada anterior antes de publicar. No reabrir B2.2 por estas observaciones sin nueva evidencia.
- **Aceptación integral:** `QA-QT-10` (QT-01…QT-16) permanece pendiente; `PUB-QT-10` mantiene Producción suspendida.

### Continuidad propuesta y estado de autorización

El resumen identifica **B2.3 «Evaluación del encaje» → B2.4 «Preguntas enológicas» → B2.5 «IA real»** como subbloques de B2 mencionados en `api/_que-tomo/turno.js` y `tests/que-tomo/conversacion/corpus_turno.test.mjs`. Esta secuencia es **referencia de planificación técnica**, no evidencia por sí sola de alcance aprobado ni autorización de ejecución.

**Antecedente histórico del 17/12 sobre B2.3 — superado por su cierre del 23/12/2026; NO es pendiente vigente:** el diagnóstico `claude/DIAGNOSTICO_7_4_CONCILIADO_CONTRATO_v1_0.md`, §3, **propone** IA para evaluar solo la lista cerrada de candidatos elegibles: `alto | medio | bajo | no_evaluable`, razones de conocimiento general, sin identificadores ni facultad de sumar vinos o inventar datos personales; orden fijo encaje → confianza personal; alternativas con encaje medio o superior. El contrato funcional de experiencia única seguía aprobado; **al 17/12 todavía no constaba en este archivo la aprobación específica de B2.3**. **Actualización al 23/12:** B2.3 fue aprobado, implementado, validado con dobles y cerrado en Preview (`4e1d6b1`), según el hito siguiente. No reabrir su autorización histórica; permanecen las decisiones de modelos, costos, topes, credenciales de Preview y aviso de privacidad para B2.5.

## HITO 7.4 — Cierre B2.3 «Evaluación del encaje» (23/12/2026)

**Estado: CERRADA, VALIDADA TÉCNICAMENTE Y PUBLICADA EN PREVIEW.** Alcance de validación: **IA simulada/proveedor doble determinista, NO evaluación de calidad con IA real**. No cierra Etapa 7.4, no autoriza iniciar B2.4/B2.5, abrir PR, fusionar a `main` ni desplegar en Producción.

**Fuente de cierre:** `CIERRE_7_4_B2_3_RESUMEN_ROADMAP.md` (resumen revisado, remitido por el usuario). Referencias de detalle: `claude/B2_3_7_4_IMPLEMENTACION_RESULTADO.md` y `claude/B2_3_7_4_PROPUESTA_TECNICA.md`. **Rama:** `etapa7-4-b2-conversacion`; commit `4e1d6b1` con árbol igual al validado; push normal y Preview READY `dpl_62g5VjxbSexMukmobVnPW78Knp2C` (Supabase Dev `jkplmhgnhiyhemcwyjvx`). IA real desactivada; sin cambios visibles en la interfaz. **Sin PR ni merge.** Producción `dpl_F5FUjTy4xoJSSssw12EjdhU9B31m` y `main` `9a804a9` informados intactos. B2.3 no agregó migraciones.

### Objetivos alcanzados y decisiones aprobadas (P1–P7)

- **Elegibilidad protegida:** el sistema determina una lista cerrada; el evaluador de IA no puede agregar candidatos, variar elegibilidad ni acceder a identificadores o datos personales estructurados (favoritos, puntuaciones, consumos, comentarios, stock, precio).
- **Encaje y cobertura:** `alto`, `medio`, `bajo` o `no_evaluable`; el servidor distingue además `no_evaluado` (no sometido a evaluación). Falta de evaluación **no equivale** a mal encaje. **P1:** el evaluador indica si el pedido contiene criterio; no cambia el contrato de intérprete B2.1, revisable en B2.5.
- **P2:** si no hay encaje medio o alto, **una sola opción tentativa**, sin alternativas, con aviso incluso cuando todos son no evaluables. Textos distintos según información insuficiente, encaje bajo, falta de evaluación y cobertura parcial; en tentativas el motivo reemplaza la introducción.
- **P3:** orden determinista: alto > medio > no evaluable/no evaluado > bajo; dentro de cada nivel, confianza personal y desempate fijo. Una opción principal más hasta dos alternativas, estas solo con encaje **medio o alto y razón válida**.
- **P4:** razones de conocimiento enológico general en respuesta estructurada y trazabilidad `grounding`/`signals`; **no** se añade visualización de razones a la interfaz en este bloque.
- **P5:** textos aprobados para evaluación no disponible, información insuficiente, encaje bajo, cobertura parcial y tentativa con vino no evaluado.
- **P6:** adaptador sobre cliente de IA de B1 probado con proveedor simulado **sin conexión al handler real**. Si falla la evaluación, degradación a regla anterior con aviso y turno `degraded`, sin respuesta 5xx.
- **P7:** formato compacto con letras, cobertura objetivo **40 candidatos (mínimo 30)**, máximo **5 razones de 120 caracteres** dentro de los **900 tokens vigentes**; cuando hay más elegibles, selección previa por confianza **provisional**.
- **Controles adicionales:** un candidato alto/medio sin razón conserva internamente nivel, pero no puede presentarse; exploración solo entre vinos presentables; no se cambian límites de IA.

**Secuencia de hitos informada:** propuesta técnica y revisión P1–P7 (17/12); aprobación de alternativa compacta de P7 e implementación local (17/12); corrección de dos textos y preparación de validación (18/12); Docker independiente del usuario (23/12); commit, push y Preview READY (23/12); cierre formal (23/12).

### Validaciones y límites de evidencia

| Control | Resultado comunicado |
|---|---|
| Docker independiente del usuario / PostgreSQL 17.12 | **VÁLIDO**, código 0; `resultados\\20261223-192637` |
| Unitarias | **390/390 aprobadas**, 0 fallidas; **82 omitidas** (472 total) |
| Pruebas de migraciones B2.1 / B1 | **43/43** y **61/61** |
| Integración PostgREST y RLS | **62/62**, sin omitidas |
| E2E Chrome, entorno de desarrollo | **19/19** |
| Compilación | OK, sin prototipos |
| Integridad de parche/árbol | SHA-256 de parche `4d68d425…e75480`; árbol `855cd2b…`; 16 archivos, rutas protegidas intactas |
| Preview | Commit y Supabase Dev verificados; IA real desactivada; `main` y Producción intactos |
| Contratos con proveedor simulado | Clasificación, orden, tentativas, cobertura, privacidad, persistencia, degradación, respuestas adversariales simuladas y QT-12 |

**No validado con IA real** (remitido a B2.5/B6): calidad enológica del encaje, uso y costo reales de tokens, adhesión del modelo al formato, resistencia real a prompt injection y sesgo por orden de candidatos. La validación de Docker y script PowerShell `validar_7_4_b2_3.ps1`, antes incierta, se informó resuelta satisfactoriamente el 23/12/2026. **Pendientes propios de B2.3: cerrados**, sin convertir los riesgos de integración futura en fallas de su validación simulada.

**Referencias:** `api/_que-tomo/evaluacion.js`, `encaje_niveles.js`, `evaluacion_ia.js`, `motor_cellar.js`, `turno.js`, `api/que-tomo.js`; pruebas `tests/que-tomo/evaluacion.test.mjs`, `motor_cellar_encaje.test.mjs`, `turno_encaje.test.mjs`, `tests/que-tomo/ia/evaluacion_cliente.test.mjs`, `tests/que-tomo/conversacion/corpus_turno.test.mjs`, `tests/que-tomo/turno.integracion.test.mjs`; script `validar_7_4_b2_3.ps1` (SHA-256 `ef3918fc…f16cf07`) y parche `etapa7-4-b2-3-encaje.patch`.

### Pendientes trasladados sin nuevos pins duplicados

- **B2.5 — IA real:** conectar adaptador y cuotas (`uso.js`); definir mensaje de sistema; medir calidad, tokens y costo; probar instrucciones adversariales, formato y sesgo de orden; evaluar el recorte a 5 candidatos y el límite de más de 40; resolver el presupuesto de llamadas (intérprete + evaluación ya utilizan las 2 llamadas vigentes; un redactor adicional exigiría combinar funciones o decidir otro límite); riesgo residual de mensaje duplicado heredado de B2.2; definir modelos, presupuesto mensual beta, credencial IA separada para Preview y aviso de privacidad. No hay autorización automática.
- **B6 — Validación integrada:** corpus completo con modelo real y rúbrica de calidad; Android/iPad/otros lectores de pantalla; decidir tratamiento del E2E de la interfaz anterior antes de publicar. Mantener `QA-QT-10` y `PUB-QT-10` abiertos.
- **Posteriores no bloqueantes:** presentación de razones de encaje en interfaz (P4); accesibilidad de B2.2 ya documentada, **no volver a crear pins**. Observaciones fuera de alcance: comentario `sin_evaluacion` en `invariantes.mjs` y exclusión de `node_modules/` en `.gitignore`; no elevar a defectos confirmados ni iniciar refactorización.

### Próximo bloque identificado: B2.4 «Preguntas enológicas»

**Estado a la fecha del cierre B2.3: siguiente bloque planificado y todavía sin autorización específica. ACTUALIZACIÓN 23/12/2026: B2.4 fue posteriormente aprobado, implementado, validado con IA simulada y cerrado en Preview (`44be026`); este pendiente histórico quedó resuelto.** La secuencia B2.3 → B2.4 → B2.5 figura como planificación técnica en `api/_que-tomo/turno.js` y en las fuentes de B2.

**Marco funcional ya aprobado:** contestar preguntas enológicas generales en una misma conversación (por ejemplo QT-10, «¿Qué es un vino de guarda?»); distinguir datos personales verificados, conocimiento general e inferencias respaldadas; sin información comercial externa inventada ni afirmar que una falla de lectura significa cava vacía.

**Propuesta técnica a delimitar antes de autorizar:** reemplazar respuestas informativas fijas para `aprender`/`comparar`; evaluar si B2.4 incluye la orientación cuando no hay candidatos (D7, QT-11) y si incorpora redactor de tres categorías para todas las respuestas o solo preguntas. El resumen del cierre informa que **las pruebas con dobles no requieren IA real ni nuevas migraciones**; usar modelo real pertenece a B2.5. Dos llamadas por turno para preguntas (intérprete + respuesta) según planificación, **no extender automáticamente el presupuesto ni sus límites**. Este alcance fue posteriormente confirmado y B2.4 cerrado el 23/12/2026; ver hito B2.4 a continuación.

## HITO 7.4 — Cierre B2.4 «Preguntas enológicas» (23/12/2026)

**Estado: CERRADA, VALIDADA TÉCNICAMENTE Y PUBLICADA EN PREVIEW.** Validación con **IA simulada/proveedor doble determinista**, **NO** con IA real; la capacidad sigue apagada en el Preview y no hubo cambios visibles. **No** implica cierre de Etapa 7.4, aprobación de B2.5, PR, merge ni despliegue productivo.

**Fuente de cierre confirmada por el usuario:** `CIERRE_7_4_B2_4_RESUMEN_ROADMAP.md` (definitivo). Detalle de ejecución: `claude/B2_4_7_4_IMPLEMENTACION_RESULTADO.md` y propuesta aprobada `claude/B2_4_7_4_PROPUESTA_TECNICA.md`.

**Trazabilidad:** rama `etapa7-4-b2-conversacion`; commit `44be02670bd0a44465da3264d11cbe65f345e757` (padre `4e1d6b1`, árbol `7411166fb34986c830b52ff98456ed0ad59880d9`). Preview READY `dpl_6TMJduokM4RZb4D8p8LAqQ8UJDKo` (Supabase Dev `jkplmhgnhiyhemcwyjvx`). Según el cierre: `main` `9a804a9` y Producción `dpl_F5FUjTy4xoJSSssw12EjdhU9B31m` intactos; sin PR ni merge. **Sin migraciones, dependencias, infraestructura ni límites nuevos**.

### Objetivos y decisiones aprobadas

- **Preguntas y comparaciones enológicas** dentro de la misma conversación, sin recomendar una botella ni alterar puerta/estado de sesión; contempla QT-10. Continuidad mediante últimos **6 mensajes**.
- **D1 — Sin vinos elegibles (QT-11):** conservar el texto original del motivo y ofrecer invitación a seguir conversando **solo** si la capacidad está habilitada y el pedido fue escrito; no generar orientación en ese mismo turno ni mostrar invitación al usar el chip. Descubrimiento amplio pertenece a B5.
- **Conocimiento general y privacidad:** las respuestas se clasifican estructuralmente como conocimiento general, sin afirmaciones personales verificadas o inferencias inventadas y sin rótulo visible obligatorio. El modelo no recibe datos estructurados de la cava; se ocultan correos, enlaces, identificadores, teléfonos y documentos del texto provisto por la persona. El historial se considera **contenido no confiable**, nunca instrucciones ni otro rol.
- **D2 — Textos aprobados:** falla: «No pude responder tu pregunta en este momento. Probá de nuevo en un rato.»; propia cava: «Puedo orientarte en general, aunque para esta consulta no estoy teniendo en cuenta los vinos de tu cava.»; consulta comercial o etiqueta externa: «Puedo orientarte sobre estilos y variedades, aunque no cuento con información comercial actualizada ni sobre etiquetas específicas fuera de tu cava.»; invitación: «Si querés, puedo orientarte sobre qué estilos o variedades buscar.»
- **Degradación segura:** ante falla, mensaje aprobado y turno `degraded`, sin 5xx ni reintentos. Cuando la capacidad no está habilitada se conserva «Todavía no puedo responder preguntas sobre vinos.»
- **Redactor limitado** a preguntas y comparaciones generales; extenderlo a recomendaciones queda para decisión de **B2.5**. QT-09 y funciones de bloques posteriores quedan excluidos.
- **Adaptador de IA B1:** preparado y probado con proveedor simulado, todavía **sin conexión al handler**. Se cerró B2.4 **sin pruebas manuales adicionales**, por decisión del usuario.

**Hitos del 23/12/2026:** revisión en lectura y propuesta; aprobación D1/D2 y controles; implementación local; Docker independiente válido; commit `44be026` con árbol idéntico, push y Preview READY; cierre formal.

### Validaciones documentadas

| Control | Resultado comunicado |
|---|---|
| Docker independiente / PostgreSQL 17.12 | **VÁLIDO**, código 0; `resultados\\20261223-211427` |
| Unitarias | **425 aprobadas**, 0 fallidas, **84 omitidas** (509 totales) |
| Migraciones B2.1 / B1 | **43/43** y **61/61** |
| Integración PostgREST y RLS | **64/64**, sin omitidas (62 previas + 2) |
| E2E Chrome en entorno de desarrollo | **21/21** (19 anteriores + 2) |
| Compilación | OK, sin prototipos |
| Integridad | Parche SHA-256 `61dff3cc…ca8745`; árbol `7411166…`; 11 archivos, rutas protegidas intactas |
| Preview | Commit, Supabase Dev, IA desactivada y Producción sin cambios, según informe |
| Casos con proveedor simulado | **QT-10, QT-11, DES-02, DES-03 y VIEW-01** (VIEW-01 solo por endpoint); contrato, textos, continuidad, persistencia, filtros, privacidad, límites y degradación |

**No validado todavía con IA real:** exactitud enológica, claridad, tono, clasificación efectiva del modelo, ausencia de etiquetas externas inventadas, resistencia a instrucciones maliciosas, tokens/costo/latencia reales ni falsos rechazos de filtros. Estas comprobaciones corresponden a B2.5/B6; **no invalidan el cierre de las pruebas simuladas de B2.4**.

**Referencias técnicas:** `api/_que-tomo/preguntas.js`, `api/_que-tomo/turno.js`, `api/que-tomo.js`; `tests/que-tomo/preguntas.test.mjs`, `turno_preguntas.test.mjs`, `tests/que-tomo/ia/preguntas_cliente.test.mjs`, `tests/que-tomo/conversacion/corpus_turno.test.mjs`, `tests/que-tomo/turno.integracion.test.mjs`, `tests/que-tomo/e2e/que_tomo.e2e.mjs`; `validar_7_4_b2_4.ps1` (SHA-256 `ae90c19d…9fcd984`) y parche `etapa7-4-b2-4-preguntas.patch`.

### Pendientes propios cerrados y pendientes trasladados (sin nuevos pins)

**Cerrados en B2.4:** definición del alcance D1/D2, prueba independiente de PowerShell y Docker, igualdad de árbol, push y Preview, más validación con proveedor simulado. **No** asumir pruebas manuales adicionales.

**B2.5 — Integración de IA real, pendientes acumulados sin autorización:**
- Adaptadores: crear intérprete y conectar intérprete/evaluador/preguntas; conectar cuotas mediante `uso.js` y consumo del intérprete, y garantizar que la capacidad se deshabilite al agotar cuota.
- Privacidad: armonizar ocultamiento de correos/teléfonos en intérprete y evaluador; excluir `estado.excluidos` de envío al modelo, prever aviso sobre nombres/gustos/vinos escritos por la persona; seguridad frente a contenido malicioso.
- Conversación: interpretar «sí, dale» después de la invitación como pregunta; decidir si el redactor se extiende a recomendaciones y cómo encaja en el límite de **dos llamadas** que ya consumen intérprete y evaluador.
- Calidad y eficiencia: medir latencias reales de llamadas secuenciales (peor caso configurado 40 s), verificación efectiva del tiempo permitido en Vercel, modelos/precios/costos, límites beta, sesgo del orden, cobertura restringida a 5 candidatos y preselección provisional para más de 40 vinos.
- Configuración: clave de IA exclusiva para rama Preview, variables `QT_IA_*`, tope de gasto en proveedor; considerar diferencia Node 22 local / Node 24 Vercel; revisar política de exceso acotado/concurrencia.
- Previos: riesgo residual de mensaje duplicado de B2.2; no reabrir como pendiente exclusivo B2.4.

**B6 — Validación integral:** corpus completo y rúbrica con IA real; Android, iPad y lectores de pantalla; decisión sobre E2E de la interfaz anterior antes de publicar. Continuar `QA-QT-10` y `PUB-QT-10` abiertos.

**Posteriores no bloqueantes / otras observaciones:** presentación visible de razones de encaje (P4); accesibilidad de B2.2; acceso de viewers desde UI (endpoint de preguntas validado, **sin** entrada visible a «¿Qué tomo?»). El comentario `sin_evaluacion` en `invariantes.mjs`, falta de regla `node_modules/` en `.gitignore` y variables generales de Preview que apuntan a Producción son **observaciones fuera de alcance**, sin autorización de refactorización. La última exige cuidado: **solo el Preview de esta rama se informa aislado en Supabase Dev; no presumir aislamiento en otras ramas**.

### Siguiente bloque: B2.5 — Integración de IA real

**Estado:** siguiente bloque previsto, **alcance concreto, modelos, presupuesto, privacidad, credenciales y condiciones de prueba pendientes de decisión y autorización expresa**. No activar IA real por este registro.

**Objetivo propuesto (no aprobación de alcance):** conectar un modelo real en Preview con Supabase Dev, medir interpretación, evaluación y preguntas bajo un presupuesto y límites definidos, sin introducir cambios en Producción.

**Decisiones abiertas antes de autorizar:** delimitar qué se prueba en B2.5 versus B6; seleccionar modelos con precios actuales verificados; aprobar tope de pruebas y tope mensual beta; clave separada Preview y `QT_IA_*`; aviso informativo o consentimiento y posible persistencia; límite de concurrencia/cuota; presupuesto de llamadas y posibilidad de redactor para recomendaciones. Las decisiones de infraestructura siguen el proceso diagnóstico → propuesta → autorización → implementación → pruebas → cierre.

## Inversión y gastos del proyecto — registro inicial
**Origen:** conversación del Proyecto «Registrar gastos de inversión», iniciada en septiembre de 2026; ampliada con gasto OpenAI en noviembre. **Responsable:** 00 / registro de inversión. **Estado:** registro histórico confirmado por el usuario; comprobantes, cotizaciones y posibles gastos adicionales pendientes de conciliación. Esta sección conserva las monedas originales: no sumar ARS y USD entre sí ni asignar un equivalente sin fecha, tipo de cambio y criterio explícitos.

| ID | Fecha registrada | Concepto | Moneda | Importe | Observaciones |
|---|---|---|---|---:|---|
| INV-001 | 2026-09-20 | Créditos Anthropic | USD | 5,00 | Compra de créditos |
| INV-002 | 2026-09-23 | Vercel | USD | 9,99 | Gasto reportado |
| INV-003 | 2026-09-23 | Dominio NIC | ARS | 8.500,00 | Registro de dominio |
| INV-004 | 2026-10-02 | Claude Pro | USD | 20,00 | Suscripción mensual por débito automático informado |
| INV-005 | 2026-11-14* | ChatGPT / OpenAI | USD | 20,00 | Suscripción mensual por débito automático informado; fecha asociada al registro, pendiente de contrastar con comprobante |
| INV-006 | 2026-11-23 | INPI — búsqueda fonética de marca | ARS | 9.249,46 | Arancel de búsqueda fonética; Legal / Marca; pago informado por el usuario |

**Total registrado (sin conversiones):** **ARS 17.749,46** + **USD 54,99**. Son subtotales en monedas diferentes, no un monto conjunto convertible por simple suma.

**Alcance del registro:** costos efectivamente comunicados; no implica que se hayan identificado todos los costos ni que exista una categoría fiscal o contable definida. Claude Pro y ChatGPT/OpenAI son suscripciones mensuales de USD 20 cada una según declaración del usuario, con débito automático y precio actualmente estable. Sus vencimientos efectivos no están confirmados: no inferirlos de la fecha del primer registro. Proyectar USD 40 por mes como gasto **esperado**, pero nunca sumarlo al total **pagado** hasta contar con confirmación del débito o una fuente verificable.

**Reglas para nueva incorporación:** fecha de transacción, concepto/proveedor, moneda, monto, categoría (dominio, infraestructura, IA, otros), periodicidad si fue informada, comprobante opcional, notas y fuente. Usar un ID `INV-` estable para cada movimiento, prevenir duplicados por proveedor-fecha-monto, y guardar quién/ cuándo lo agregó o corrigió.

**Requisitos para la visualización en «Mi Cava — Centro de Proyecto»:** sección independiente **«Inversión y gastos»** en navegación; tarjetas de subtotal por moneda (ARS y USD), tabla cronológica con filtros por proveedor, categoría, fecha y moneda, formulario de alta/edición y exportación CSV/XLSX si está disponible; opcionalmente conversión a una moneda de referencia con cotización, fecha y criterio transparentes. Conservar `INV-` y el historial de cambios. Si el Site guarda ediciones en D1 como propuestas, **no presentarlas como sincronizadas con GitHub** hasta tener mecanismo de conciliación. No alterar otros IDs del backlog ni confundir movimientos financieros con pendientes.

**Nota:** *La fecha del gasto OpenAI proviene del momento de registro recuperado, no de un comprobante verificado. Revisar al conciliar gastos.*

**Seguimiento automático propuesto (23/11/2026):** mantener una tabla separada de suscripciones (proveedor, importe esperado, moneda, periodicidad mensual, fecha de próximo débito por confirmar, estado activa/pausada) y movimientos reales. El Site puede generar vencimientos previstos y recordatorios; una imputación automática como *pagada* requiere verificación autorizada de la transacción o confirmación del usuario. Las ediciones del Site se guardan como propuestas locales hasta conciliar con GitHub. Evitar duplicados por período, proveedor e ID. No hay automatización de contabilización aprobada todavía.

## Consolidación transversal y acceso al proyecto (23/11/2026)
**Objetivo confirmado:** el usuario necesita dos vistas de la MISMA historia: (a) `Mi Cava — Centro de Proyecto`, tablero privado, interactivo, con etapas, hitos, pins, decisiones y gastos; y (b) un Archivo Maestro detallado, consultable y versionado. No tratar la copia importada al Site como fuente definitiva si diverge del documento de GitHub.

### Estado de las herramientas, pendiente de comprobación operativa
- **GitHub:** este `ROADMAP_MAESTRO.md` está en rama `docs/roadmap-maestro-v2` y no en `main`; continúa como archivo oficial de trabajo/versionado. La estructura puede ampliarse sin alterar el producto.
- **Site:** se informó creación y despliegue privado de una primera versión; ediciones posteriores con mejoras de roadmap, colores y «Historial de cambios», y una versión de revisión con gastos y suscripciones. **El estado de despliegue exacto de esta última versión debe comprobarse**. No asumir que la última edición de revisión ya se encuentra en vivo.
- **Datos del Site:** el tablero representa una instantánea del roadmap y guarda ediciones propias como propuestas; no hay sincronización bidireccional confirmada. Los pagos y cambios de estado que surjan en Site deben conciliarse con el registro documental por ID y versión.
- **Privacidad:** el Site se informó de acceso restringido; el repositorio GitHub `kevinbeltran111/mi-cava` es público. No incluir información personal sensible, secretos ni detalles internos de seguridad en su documentación pública.

### Brechas históricas identificadas — no equivalen a tareas de desarrollo
| Área | Qué falta consolidar | Fuente de contraste | Estado |
|---|---|---|---|
| Etapas 1–4 | Descripción, entregables, decisiones, fechas y evidencias de cierre | Historial temprano / GitHub | Por recuperar y verificar |
| Etapa 5 | Detalle de abrir botella, stock, consumos, puntuación y experiencia sin stock | Conversación 02 y cambios de código | Hito principal cerrado; detalle documental por completar |
| Etapa 6 | Resultado actual de UX-P01 a UX-P11; distinguir correcciones ya publicadas de ideas pendientes | Conversación 03, testers, producción | En conciliación |
| Etapa 7.1 | Completar acta de cierre y referencias exactas de pruebas; migración de modelo aplicada según README Supabase (revisión 09/11) | Conversación 05, migraciones y documentación | Parcialmente documentada |
| Etapas 7.2 / 7.3 | Localización de actas y procedimientos completos; actualizar referencias comprobables | Conversaciones 05.2 y 05.3, PR #7 y #8 | Hitos cerrados; documentación parcial ubicada |
| Etapa 7.4 | Subbloques, decisiones detalladas y estado real de integración; no inferir despliegues | Conversación 05.4 | En desarrollo, conciliación continua |
| Marca M01 | Estado de búsqueda fonética, acreditación y decisión de registro marcario | Conversación 04.1 / INPI | Pago de búsqueda confirmado; resultado por verificar |
| Legal L01 / LEG-01 / PRIV-01 | Titularidad de activos, documentos legales, cookies, imágenes, privacidad y fechas de revisión | Conversación 04 | Frente paralelo sin cierre inferido |
| Infraestructura SEC-01 / TECH-01 | Estado efectivo de seguridad, migraciones, auditorías y deuda técnica | Conversación 99 | Análisis por realizar; sin cambios autorizados |
| Finanzas | Conciliar seis movimientos, comprobantes y nuevos débitos; mantener previstos separados de pagados | Conversación Registrar gastos de inversión y Site | Seis movimientos asentados; sincronización pendiente |

### Reglas operativas para cerrar la conciliación
1. **Un ID, un registro.** Nuevas pruebas o decisiones enriquecen un ID preexistente; no lo duplican.
2. **Una etapa puede cerrarse con pendientes residuales.** Los pendientes conservan estado propio sin reabrir por defecto el hito.
3. **Prueba de cierre:** registrar evidencia de código/PR, validación y publicación como hechos distintos. Si solo hay confirmación conversacional, atribuirla claramente.
4. **Preservar el historial de decisiones descartadas** con motivo, fecha/fuente disponible y eventual disparador de revisión.
5. **No sumar costos proyectados al pagado.** El documento financiero mantiene subtotales ARS/USD y el Site no genera pagos reales solo por alcanzar un vencimiento.
6. **Las actualizaciones del Site no quedan automáticamente en GitHub.** Hasta que haya integración validada, el cambio debe importarse/conciliarse explícitamente.
7. **No se autorizan implementaciones por actualizar el roadmap.** Antes de mergear este archivo a `main`, revisar contenidos, riesgos de publicar datos y posibles conflictos con cambios documentales posteriores.

### Orden recomendado de recuperación (no bloquea Etapa 7.4)
1. Completar Etapas 1–6 y el inventario UX histórico; 2. precisar Etapas 7.1 y 7.4; 3. conciliar estado de Legal/Marca/99; 4. incorporar referencias y enlaces accesibles desde el Site; 5. probar consistencia por IDs y conciliación Site ↔ GitHub.


## Reconstrucción histórica — evidencias del producto inicial (23/11/2026)
**Advertencia metodológica:** se identificaron capacidades en el repositorio y en una auditoría técnica histórica del 10/10/2026, pero **NO** hay prueba suficiente para atribuir cada capacidad a un número exacto de Etapa 1, 2, 3 o 4 o asignar una fecha individual de cierre. Se documentan como secuencia histórica funcional **sin inventar hitos formales**. El mapa de etapas 1–4 sigue pendiente de conciliación con sus conversaciones de origen.

### Capacidades tempranas con evidencia histórica
| Bloque funcional histórico | Evidencia documentada | Estado de archivo |
|---|---|---|
| Biblioteca web | SPA React/Vite con Supabase y despliegue Vercel; catalogación de vinos | Existente al baseline de octubre |
| Control de acceso y roles | Inicio por link mágico; roles admin/editor/viewer; solicitudes e invitaciones | Existente al baseline de octubre; comportamiento actual se valida aparte |
| Identificación por fotografía | Foto → identificación IA Anthropic → revisión humana antes de guardar | Existente al baseline de octubre |
| Cava personal y datos privados | Identidad del vino separada de precio/stock/favoritos; roles viewer sin cava | Existente al baseline de octubre |
| Búsqueda y filtros | Bodega, varietal, añada, región/lugar, stock, Tengo/Tomé, Favoritos | Existente al baseline de octubre; versiones posteriores modificaron filtros |
| Duplicados | UX-19, distinguir agregar a vino existente y guardar otro | Confirmada por auditoría histórica; verificar referencia de cierre |
| Abrir y registrar consumo | RPC para descontar stock y registrar experiencia, puntuación y comida | Etapa 5 cerrada según registros de producto |
| UX-20 — Guardar/Tener/Probar | Intenciones separadas en alta; estado «Guardados» definido como stock 0 y sin consumos | Integrado en PR #2; cierre y Producción confirmados por usuario |
| UX-21 — Vistas | Tarjetas, cuadrícula compacta y lista compacta | Integrado en PR #6, comprobaciones de Producción informadas OK |

**Referencias consultadas:** `README.md` y `supabase/README.md` del repositorio, auditoría del 10/10/2026 y commits/PRs. No convertir el texto del README raíz en una descripción de la UX vigente: conserva ejemplos y afirmaciones de fases anteriores, incluso sobre visibilidad de vinos y roles que contradicen la Cava personal actual.

### Conciliación de TECH-01 — evidencia posterior al diagnóstico inicial
La auditoría histórica del 10/10 detectó migraciones ausentes en el repositorio y `schema.sql` desactualizado. El trabajo posterior generó **dos baselines de Producción verificados** (schema público y Storage), movió el SQL antiguo a `supabase/historico/` y documentó el procedimiento en `supabase/README.md`. Fue integrado mediante [PR #1](https://github.com/kevinbeltran111/mi-cava/pull/1), merge `d79a0f2`, con origen en commit `6f63816`.

**Conclusión delimitada:** se resolvió la **falta de baseline versionado a fecha 10/10**. Esto no implica que los hallazgos originales de RLS, Storage, permisos, Realtime, atomicidad o debugging se hayan corregido, ni que todos sigan vigentes: sus estados requieren nueva evaluación de Producción. **SEC-01** es el registro principal de seguridad y no se duplica dentro de TECH-01.

El `supabase/README.md` indica migración `20261025000000_etapa7_modelo_inteligencia.sql` de Etapa 7.1 aplicada (comprobación de historial de Producción el 09/11/2026), seis tablas de inteligencia y pruebas locales. La documentación de ese mismo archivo contiene al menos una afirmación histórica desactualizada sobre 7.2-A («no aplicada»), contradicha por el cierre posterior de 7.2 validado en Producción. Esto exige **lectura con fecha de corte** y no demuestra un problema de despliegue actual.

### Clasificación histórica de observaciones de octubre — no reabrir automáticamente
| Tema de auditoría histórica | Referencia de backlog | Estado para planificación |
|---|---|---|
| Migraciones y baseline sin versionar | TECH-01 | **Resuelto en lo relativo al baseline de 10/10**; revisar mantenimiento documental posterior |
| RLS, privilegios y exposición efectiva | SEC-01 | Pendiente de evaluación por 99, sin vulnerabilidad confirmada por este documento |
| Storage y fotografía de etiquetas | PRIV-01 / SEC-01 | Verificar políticas actuales antes de concluir |
| Realtime, carga no atómica, instrumentación de depuración | TECH-01 | Observaciones del diagnóstico histórico; estado actual por verificar |
| Flujo de ingreso como viewer/editor y referencias antiguas del README | TECH-01 / experiencia de beta | Describir comportamiento actual con evidencia, no usar README histórico como especificación |
| Estado de emails/Resend | QA-72-RESEND | Tiene seguimiento específico posterior; no crear otro ID |
| UX de alta, fotografía y navegación | UX-P01 a UX-P09 | Contrastar con producción o cierres antes de mover estados |

### Siguiente bloque de conciliación
Recuperar el mapa formal de etapas 1–4 de sus registros originales; después, verificar cada `UX-P0x` de Etapa 6 contra sus cierres y la UI real. El hallazgo documental no habilita modificaciones técnicas o de seguridad.

## Conciliación de los 11 pins históricos de UX de Etapa 6 (23/11/2026)
**Fuente examinada:** `src/App.jsx` en `main`, en sus segmentos de alta/foto, ficha/experiencias, estado, filtros y carga; `README.md` y antecedentes de PR #2 (UX-20) / cambios de UX-21. **No se ejecutó la aplicación ni se comprobó el despliegue con un usuario real.** En consecuencia, «implementado en código» no equivale por sí solo a «cerrado y validado en Producción».

| Pin | Evidencia encontrada en código | Estado documental recomendado |
|---|---|---|
| UX-P01 | Superficie fotográfica interactiva y panel con inputs separados para cámara y galería (`setShowPhotoSourceSheet`, `cameraInputRef`, `galleryInputRef`). | Funcionalidad implementada; prueba táctil/accesibilidad pendiente. |
| UX-P02 | En «Revisá los datos» se muestra `draft.foto` y un toque abre zoom (`setShowPhotoZoom`). | Funcionalidad implementada; confirmar experiencia visual. |
| UX-P03 | `canGoBack` / `goBack` y botón `aria-label="Atrás"`; el borrador y la foto se conservan. | Funcionalidad implementada; validar recorrido completo. |
| UX-P04 | La alternativa manual inicial fue retirada de la superficie principal; `Completar los datos manualmente` aparece como recuperación tras error de IA. | Decisión de interfaz materializada; validar que el usuario pueda avanzar sin IA en situaciones relevantes. No marcar resuelto por defecto. |
| UX-P05 | `runIdentify` distingue `multiples_vinos`, indica «Veo más de un vino en la foto» y permite «Elegir otra foto». | Ruta implementada; comportamiento de detección real por probar. |
| UX-P06 | Iconos `Wine` y placeholders, sin prueba visual ni cierre verificable para el comentario histórico. | Mantener por verificar. |
| UX-P07 | La existencia de onboarding 7.2 no prueba que sea necesario ni deseable un tutorial adicional de alta. | Mantener evaluación condicionada a feedback. |
| UX-P08 | Persisten expresiones de producto y referencias a nombres históricos; M01 define estrategia marcaria. | Mantener evaluación ligada a M01. |
| UX-P09 | `hasLoadedOnceRef` mantiene grilla visible en recargas posteriores; `loadSeqRef` evita que cargas solapadas se pisen. | **Parcialmente mitigado en código**. Retorno de foco / recarga al volver a la app sigue sin prueba. |
| UX-P10 | `Tus experiencias` figura en la ficha individual; esta evidencia no acredita historial global de consumos. | Mantener pendiente de evaluación, sin crear defecto. |
| UX-P11 | Favorito directo desde ficha y en vistas compactas; filtro `Solo favoritos`; promedio derivado de `consumos.puntuacion`, experiencias con comida/comentario por vino. | Funcionalidad presente; utilidad y presentación siguen bajo seguimiento. |

**Resultado de esta pasada:** 5 funcionalidades originales materializadas en el código (`UX-P01` a `UX-P05`), 1 caso mitigado parcialmente (`UX-P09`), y 5 ítems de evaluación o revisión histórica (`UX-P06`, `UX-P07`, `UX-P08`, `UX-P10`, `UX-P11`). **Cero pins dados por cerrados en Producción en esta pasada** por falta de prueba específica. El detalle del resultado se enlaza a los IDs preexistentes, sin duplicar tareas.

**Precaución adicional:** la evidencia leída de la interfaz de alta muestra que la carga manual solo aparece al fallar la IA; esto es una decisión UX potencialmente relevante para accesibilidad y conexiones limitadas, no una autorización para cambiarla. Revisar con criterio del producto antes de emitir instrucciones de implementación.

**Próximo contraste prioritario:** probar en la beta actual los caminos concretos de foto, regreso, revisión y varios vinos, y recuperar cierres comunicados en conversación 03, si están disponibles. Un resultado satisfactorio puede convertir «implementado» en «cerrado», con fecha y evidencia. Mantener separado este trabajo del desarrollo activo de la Etapa 7.4.

## Etapas 1–4 — reconstrucción documental, sin asignaciones artificiales (27/11/2026)
**Alcance de investigación:** búsqueda de antecedentes personales disponibles, consultas de archivos del Proyecto/Library, revisión de `README.md` y `supabase/README.md` en GitHub, y búsqueda de commits con las expresiones «Etapa 1», «Etapa 2», «Etapa 3», «Etapa 4». **Resultado:** no se obtuvo una fuente directa que defina el plan original y su división formal en las cuatro etapas. Las coincidencias de texto en commits de subetapas 7.x no demuestran nombres de las etapas históricas iniciales.

### Evidencia positiva anterior a Etapa 5
La plataforma contaba con una base funcional documentada en el estado de Producción al 10/10/2026: catálogo web, cuentas e invitaciones por magic link, roles, integración Supabase/Vercel, identificación de vino por foto con revisión humana, biblioteca individual, datos privados de stock/precio/favorito, búsqueda y filtros. **No se asigna ninguna funcionalidad a una Etapa 1–4 sin el plan original**. Referencias: `README.md`, `supabase/README.md` y baseline integrado mediante PR #1 (`d79a0f2`), que reproduce un estado de Producción, no una cronología completa.

| Etapa | Nombre original | Objetivo aprobado | Evidencia de implementación | Cierre y fecha | Estado documental |
|---|---|---|---|---|---|
| 1 | No recuperado | No recuperado | Existencia de una app anterior a Etapa 2; alcance no atribuible | Sin corroborar | Fuente original requerida |
| 2 | Título formal no recuperado; descriptivo: información del vino y stock | Ampliar datos de procedencia y cantidad de botellas (según informe retrospectivo) | Se reporta incorporación de `region`, `lugar`, `stock`, migración de vinos previos y cambios de UI | Implementación retrospectivamente reportada; fecha no consta | Parcialmente recuperada |
| 3 | Título formal no recuperado; descriptivo: identificación fotográfica e IA | Identificar vinos desde etiqueta con revisión y guardado humanos (según informe retrospectivo) | Se reporta identificación asistida por Anthropic, campos propuestos, manejo de desconocidos y control humano | Implementación retrospectivamente reportada; pruebas originales y fecha no constan | Parcialmente recuperada |
| 4 | Título formal no recuperado; descriptivo: búsqueda, filtros y ordenamiento | Facilitar consulta de vinos propios (según informe retrospectivo) | Se reportan búsqueda por campos, filtros combinables, órdenes, conteo y limpieza; conformidad del usuario | Validación funcional reportada retrospectivamente; fecha no consta | Parcialmente recuperada |

**Solicitud dirigida:** recuperar de las conversaciones o documentos originales los nombres, objetivos, decisiones, cambios realizados, fechas y evidencias de cierre de Etapas 1–4. Diferenciar literalmente fuente de interpretación, reconocer lo no recuperable y no inventar contenido. No ejecutar cambios en código, GitHub o Site durante la extracción.

**Próximo paso en conversación 00:** contrastar el informe histórico con documentación y commits, completar las fichas, conciliar IDs sin duplicación y preparar actualización posterior del Site con control de versión.

## Informe histórico adicional — extracción de conversación Etapa 5 (27/11/2026)
**Origen y jerarquía:** el usuario aportó «INFORME DE RECUPERACIÓN HISTÓRICA — ETAPAS 1 A 4», elaborado desde una conversación concentrada principalmente en Etapa 5. Contiene referencias retrospectivas, **no transcripciones ni documentación primaria completa** de las cuatro primeras etapas. Por ello se registra como fuente histórica secundaria, con atribución y límites explícitos. Ningún título descriptivo siguiente equivale a denominación oficial ni se asignan fechas o commits originales que no consten.

### Etapa 1 — Base inicial (denominación meramente descriptiva)
- **Único dato recuperable:** existía una aplicación previa a Etapa 2.
- **No demostrado:** nombre, alcance inicial, tecnología introducida específicamente entonces, criterios de aceptación, pruebas, fecha de cierre, decisiones ni pendientes originales.
- **Tratamiento:** ficha histórica abierta por falta de fuentes, sin atribuir funciones actuales a esta etapa.

### Etapa 2 — Datos del vino y stock (descripción retrospectiva)
- **Objetivo reportado:** incorporar procedencia y cantidad de botellas.
- **Implementación reportada:** `region`, `lugar`, `stock`; validación de stock entero no negativo; migración de vinos preexistentes; actualización de formularios y tarjetas.
- **Evidencia y límites:** la extracción de conversación presenta estos resultados como implementados, pero no adjunta migración original, commit, pruebas ni acta. No asignar la posterior separación de `wine_privado` o la acción «Abrir» a esta etapa.
- **Estado documental:** implementación reportada como completada; cierre formal/fecha pendientes de fuente primaria.

### Etapa 3 — Identificación mediante fotografía e IA (descripción retrospectiva)
- **Objetivo reportado:** proponer datos de vino desde una foto y permitir su revisión.
- **Flujo:** foto → identificación IA → revisión humana → guardado; **la IA no guarda ni define stock automáticamente**.
- **Campos reportados:** nombre, bodega, varietal, añada, región/lugar, precio cuando figure impreso, maridaje, notas técnicas, confianza y advertencia; valores desconocidos pueden ser `null`. La extracción indica que notas técnicas no se persistían y confianza no se mostraba, sin afirmar que fueron descartes deliberados.
- **Evidencia y límites:** implementación reportada; no se recuperan tasa de aciertos, pruebas, commits, fecha de cierre o evidencia de carga por galería en esta etapa. No atribuir mejoras posteriores de UX a la versión original.

### Etapa 4 — Búsqueda, filtros y ordenamiento (descripción retrospectiva)
- **Objetivo reportado:** facilitar búsqueda de vinos propios y ordenar la biblioteca.
- **Implementación reportada:** búsqueda textual por nombre, bodega, varietal, región, lugar y añada; filtros combinables por región, lugar, bodega, varietal, añada y stock; orden por nombre A–Z/Z–A, precio ascendente/descendente y stock descendente, junto con opciones preexistentes no detalladas; contador de resultados y limpieza de filtros.
- **Validación:** el informe señala conformidad expresa del usuario con su funcionamiento; no se dispone de test cases, commit original ni fecha.
- **Distinción temporal esencial:** «con stock/sin stock» no equivale a los actuales «Tengo/Tomé». La semántica de `Tomé` basada en consumos se consolidó en Etapa 5. El filtro específico de Favoritos también es evolución posterior, aunque el dato pudiera existir antes.

### Decisiones transversales sin atribución temporal comprobada
- **Biblioteca personal y evolución:** priorizar valor personal y luego inteligencia y Descubrir; sin inferir que esa formulación ya existía en Etapa 1.
- **Arquitectura:** React/Vite, Supabase, Vercel, Storage, Auth y API de Anthropic, según descripción retrospectiva. No asignar adopción de cada componente a una etapa sin evidencia.
- **Privacidad:** separación entre identidad del vino (`wines`) y datos privados (`wine_privado`); modelo consolidado ADMIN/EDITOR/VIEWER. No atribuirlo automáticamente a Etapas 1–4.
- **Metodología:** decisiones funcionales con usuario → prompts Claude → cambios → validaciones → pruebas del usuario → cierre documental. Un incidente de recuperación del archivo `App.jsx` corresponde a Etapa 5, **no** a Etapas 1–4.

### Conciliaciones y prioridades posteriores
1. La Etapa 1 continúa siendo el vacío histórico principal: recuperar plan original si existe, pero no bloquear la documentación actual.
2. Las Etapas 2–4 ahora tienen fichas descriptivas sustentadas en **testimonio retrospectivo**, no actas definitivas. No elevar su certeza sin fuentes adicionales.
3. Si aparece el plan/commits originales, contrastar títulos, fechas, pruebas, migraciones y pendientes con estas fichas y actualizar por evidencia.
4. Conservar los IDs existentes y el detalle histórico de UX-P01…UX-P11 sin mezclar mejoras recientes con funcionalidades de las primeras etapas.
5. El Centro de Proyecto debe recibir **solo una propuesta de actualización documental versionada**, nunca una sobreescritura directa ni una sincronización presumida. Mantener separados el registro del Site y este archivo GitHub.


## Conciliación Site ↔ Archivo Maestro — diagnóstico de instantánea (27/11/2026)
**Alcance: documental y de lectura.** Se inspeccionó el HTML de **vista previa** de «Mi Cava — Inversión y gastos» guardado en Library el 23/11/2026, **no** el estado actual de la base D1 alojada. Los datos de la vista previa contienen una instantánea importada, que puede diferir de los cambios posteriores en el Site en vivo; ninguna conclusión de este bloque autoriza una escritura en D1, el despliegue del Site ni sincronización automática.

### Resultados contrastados
- El HTML incluye **27 registros de pendientes/pins** con IDs estables: 22 entradas del registro central de pendientes (de UX-22 a TECH-01) más cinco pendientes residuales de 7.2 (QA-72-IOS, QA-72-RESEND, QA-72-WSL, OPS-72-RESTORE, GIT-72-CLEAN). La versión 3.1 contiene esos mismos identificadores de seguimiento: **no crear otros ni renumerar los existentes**.
- La vista previa presenta **13 tarjetas** de roadmap; el archivo maestro actual ya documenta además «Etapa 7.5 — Otras puertas de ¿Qué tomo?» (sin implementación) y reconstruye descriptivamente Etapas 1–4. Son candidatos a **nuevas fichas de hitos/etapas**, no nuevos registros en el conjunto de 27 pins.
- Los seis movimientos **INV-001…INV-006** de la vista previa coinciden nominalmente en moneda/importe con el registro oficial: ARS 17.749,46 y USD 54,99. El seguimiento de suscripciones debe seguir separado de pagos efectivos.
- El HTML declara como fuente una revisión/commit anterior del Roadmap Maestro, mientras que el documento actual es v3.1 al inicio de este contraste. Por tanto **la copia importada no está actualizada a la documentación más reciente**.
- Cambios documentales posteriores a la instantánea: Etapas 1–4 reconstruidas parcialmente con fuente retrospectiva, Etapa 7.5 planificada, TECH-01 parcialmente resuelto (baseline versionado), UX-P01…UX-P11 con evidencia del código y M01 con pago de arancel de búsqueda. **No importar con operación de reemplazo global.**
- El HTML incluye lógica de conexión a rutas de API del Site (`/api/changes`, etc.), pero el archivo local de solo lectura no prueba acceso efectivo, despliegue ni persistencia D1. Verificaciones de instancia viva aún son requeridas.

### Contrato de conciliación controlada (propuesta; NO implementado)
**Registros clave y origen:**
1. **Pendientes/pins**: clave `pin:<ID>` (ej. `pin:UX-P01`), estado original y cambios D1 con autor/fecha. Dato original del roadmap como baseline; ediciones manuales del Site son cambios de usuario a preservar.
2. **Etapas/hitos**: clave `stage:<stage_key>` estable, independiente del título visible. Para Etapas 1–4 usar `stage:1`…`stage:4` con rótulos *descriptivos/provisionales*. Etapas 7.1–7.5 con claves independientes, sin colapsar en etapa 7.
3. **Gastos realizados**: clave `expense:<INV-ID>`. **Suscripciones previstas**: clave `subscription:<provider-id>:<period>`, distinta de pago realizado; confirmar un período una sola vez y enlazar el INV creado.
4. **Decisiones**: clave estable por decisión cuando se registre; no inventar una identidad nueva para afirmaciones indistinguibles de un pin o etapa ya existente. Distinguir decisión aprobada, idea, antecedente y propuesta de desarrollo.
5. **Audit trail**: nunca eliminar ni reescribir entradas históricas; las conciliaciones producen eventos nuevos con campo, anterior/nuevo, fuente y usuario responsable.
 
**Control de versiones por fila:** `source_ref` (GitHub/archivo/rama), `source_version` (3.2 o posterior), `source_commit_sha` íntegro, `base_record_fingerprint` y `last_site_revision` (o equivalente observable desde D1). La huella del dato base sirve para detectar cambios, **no** como permiso de sobrescribir cambios locales.

**Algoritmo conceptual de tres vías:**
- **Igual en base, GitHub y Site:** sin acción.
- **Cambio solo en GitHub desde la base:** proponer actualización de campos documentales; aplicarla únicamente si la fila D1 no cambió y hay aprobación.
- **Cambio solo en Site:** conservar D1, marcar propuesta pendiente de conciliación; no propagar automáticamente al repositorio.
- **Cambios concurrentes en el mismo campo:** conflicto visible para revisión humana (valor base, GitHub, Site, fecha/autores); nunca elegir por «último guardado» ni por prioridad implícita.
- **Nueva etapa documentada en GitHub:** proponer creación de ficha nueva, sin contarla como pin ni modificar los 27 IDs.
- **Elemento presente en Site pero ausente en archivo:** preservar; investigar antes de eliminar o renumerar.
- **Gastos y pagos:** importación idempotente por ID y, para suscripciones, período + proveedor. No sumar pagos previstos a totales efectivos.

**Secuencia recomendada antes de tocar D1:**
1. Desde el Site vivo, obtener **exportación de datos y de cambios** con IDs, valores actuales, revisiones, autor y fecha, y **copia de respaldo verificable**. La vista previa no sustituye el export real.
2. Construir informe de diferencias en modo **solo lectura**: sin cambios / nuevas fichas / campos actualizables / divergencias de usuario / conflictos / sin evidencia suficiente.
3. Presentar propuesta campo por campo y solicitar aprobación específica para aplicar.
4. Aplicar en transacciones/revisiones condicionadas, preservando historial e IDs; comprobar 27 pins y seis gastos, y capacidad de reversión.
5. Dejar un manifiesto auditable de conciliación con versión, commit, origen, cantidad de filas y conflictos. Mantener **desactivada** cualquier sincronización automática hasta aprobación específica.

**Restricciones permanentes:** no leer ni copiar secretos ni datos privados de usuarios de la app; el Site gestiona información de proyecto, no Cavas individuales. No publicar el Site ni modificar la aplicación, Supabase, Vercel o producción por documentar este contrato. No reinterpretar un cierre histórico solo porque el estado de una tabla sea distinto.
