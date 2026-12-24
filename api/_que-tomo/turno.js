// =============================================================================
// Etapa 7.4-B2.1: acción «turno» de «¿Qué tomo?» (contrato SalidaTurno v1).
// =============================================================================
// { accion: "turno", sesionId?, texto?, puerta? }
//   texto   mensaje libre (1 a 1000 caracteres; en blanco = sin texto)
//   puerta  chip: "cellar" | "food" | "discovery"
//   Hace falta texto o puerta. Sin sesionId empieza una conversación.
//
// Dos fases:
//   1. CALCULAR, sin escribir ni bloquear nada: sesión y últimos turnos
//      (cliente del usuario, RLS), interpretación, permisos por intención y,
//      si corresponde, la recomendación de la cava con la selección y el
//      motor vigentes (prepararCellar + motor + validarSalidaMotor).
//   2. CONFIRMAR con UNA llamada a qt_registrar_turno (service_role): turno
//      del usuario, contexto, ítems y turno del asistente, todo o nada. Si
//      otro pedido confirmó antes sobre la misma revisión → 409
//      turno_en_curso, sin escrituras.
//
// Permisos por intención (sin ampliar privilegios):
//   admin / editor  elegir de SU cava; el resto, informativo en B2.1
//   viewer          nunca se lee su biblioteca ni recibe ítems; elegir de
//                   la cava → respuesta informativa (200, no 403)
// Acciones (abrir, reservar, registrar consumo): en B2.1 nunca se ejecutan
// desde el turno; accionesEjecutadas siempre vacío.
//
// 7.4-B2.2 (cambios aditivos, compatibles con SalidaTurno v1):
//   A. cada recomendación trae su `explicacion`;
//   B. el texto del asistente que recomienda es una introducción breve, sin
//      nombres ni explicaciones (las muestran las tarjetas);
//   C. la explicación presentada se guarda en recommendation_items.grounding
//      (`explicacion`), junto a la evidencia, para el historial.
//
// 7.4-B2.3 (evaluación del encaje, solo con dobles; IA real en B2.5):
//   * un pedido ESCRITO de la cava (intención elegir, origen texto) pasa por
//     evaluarEncaje (evaluacion.js) sobre la lista cerrada de prepararCellar;
//     un chip nunca llama al evaluador;
//   * aplicada → motorCellar ordena por encaje y después confianza; razones
//     en `afirmaciones` (categoría general), grounding y signals;
//   * criterio ausente → regla vigente, sin aviso;
//   * no disponible (sin IA, error, respuesta inválida o sin razón
//     presentable) → regla vigente con el aviso evaluacion_no_disponible y
//     el turno del asistente queda «degraded» con el código;
//   * opción tentativa (sin encaje ≥ medio) → una sola, sin alternativas, y
//     el texto del asistente es el de su motivo (no la introducción);
//   * cobertura parcial → aviso cobertura_parcial (salvo que la tentativa sea
//     un vino no evaluado, que tiene su propio texto).
// La interfaz no cambia: los campos nuevos de la SalidaTurno son aditivos.
//
// 7.4-B2.4 (preguntas enológicas, solo con dobles; IA real en B2.5):
//   * aprender y comparar pasan por responderPregunta (preguntas.js) si la
//     capacidad está habilitada: resultado «responde», sin recomendaciones,
//     con una afirmación de categoría general. No se lee la cava, así que
//     vale también para viewers y no depende de esa lectura;
//   * pregunta por la propia cava o por datos comerciales → aclaración fija
//     delante de la orientación general;
//   * capacidad habilitada pero sin respuesta utilizable → texto de falla y
//     turno «degraded» con el código. Sin la capacidad (hoy, siempre en el
//     handler efectivo) → el texto informativo anterior;
//   * sin vinos elegibles: texto fijo del motivo; si el pedido fue escrito y
//     la capacidad está habilitada, se agrega la invitación a preguntar.
//
// Fuera de B2: preferencias positivas, exclusiones y referencias (B3),
// comida (B4) y descubrimiento (B5). IA real: B2.5.
// =============================================================================

import { construirContexto } from "./contexto.js";
import { textoDeAfirmacion } from "./motor_cellar.js";
import { temporalDeFiltros } from "./refinamiento.js";
import { leerSesion, leerTurnos, registrarTurno } from "./sesiones.js";
import {
  PUERTAS_CHIP, contextoInicial, esContextoConversacion, normalizarContexto, siguienteContexto, estadoSesionPublico,
} from "./estado.js";
import { interpretar, interpreteSinIA } from "./interprete.js";
import { evaluarEncaje, evaluadorSinIA, ESTADOS_EVALUACION, VERSION_EVALUACION } from "./evaluacion.js";
import { MOTIVOS_TENTATIVA } from "./motor_cellar.js";
import { responderPregunta, respondedorSinIA, preguntasHabilitadas, ALCANCES } from "./preguntas.js";
import { CODIGOS_IA } from "../_ia/cliente.js";

export const VERSION_SALIDA_TURNO = "turno-1";
export const VERSION_TURNO = "7.4-B2.1";
export const MAX_TEXTO = 1000;
export const MAX_RESPUESTA = 4000;
export const TURNOS_PARA_INTERPRETE = 6;
export const INACTIVIDAD_MS = 2 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES_CON_CAVA = ["admin", "editor"];

export const TEXTOS = Object.freeze({
  // 7.4-B2.2 (P1): solo menciona lo disponible; la sugerencia «Elegir de mi
  // cava» se ofrece al comienzo de cada conversación.
  degradado: "Todavía no puedo interpretar mensajes escritos. Por ahora puedo elegir una botella de tu cava con la opción «Elegir de mi cava», al comienzo de cada conversación.",
  sinCava: "Tu cuenta no tiene una cava propia, así que no puedo elegir entre tus botellas.",
  comidaNoDisponible: "«Acompañar una comida» todavía no está disponible.",
  descubrirNoDisponible: "«Quiero que me sorprendas» todavía no está disponible.",
  preguntasNoDisponibles: "Todavía no puedo responder preguntas sobre vinos.",
  // 7.4-B2.4: textos aprobados (23/12/2026).
  preguntaFallida: "No pude responder tu pregunta en este momento. Probá de nuevo en un rato.",
  aclaracionPregunta: {
    [ALCANCES.CAVA]: "Puedo orientarte en general, aunque para esta consulta no estoy teniendo en cuenta los vinos de tu cava.",
    [ALCANCES.EXTERNO]: "Puedo orientarte sobre estilos y variedades, aunque no cuento con información comercial actualizada ni sobre etiquetas específicas fuera de tu cava.",
  },
  invitacionPreguntas: "Si querés, puedo orientarte sobre qué estilos o variedades buscar.",
  accionNoDisponible: "Desde acá no abro ni reservo botellas. Para hacerlo, usá los botones de la recomendación: siempre te pido confirmación.",
  otro: "No entendí bien el pedido. Podés elegir una de las opciones o contarme qué tenés ganas de tomar.",
  errorLectura: "No pude leer tu información en este momento, así que no puedo recomendarte nada. Probá de nuevo en un rato.",
  sinCandidatos: {
    biblioteca_vacia: "Todavía no cargaste vinos en Mi Cava, así que no puedo elegir entre tus botellas. Cuando agregues alguno, lo voy a tener en cuenta.",
    sin_stock: "Todas las botellas de tu cava figuran sin stock, así que no tengo ninguna para proponerte.",
    excluidos_por_restriccion: "Las botellas que tenés disponibles quedan fuera por las restricciones que registraste.",
    excluidos_por_filtro: "Con lo que pediste en esta conversación no queda ninguna botella disponible.",
    excluidos_por_reserva: "Las botellas que tenés disponibles están reservadas para una ocasión especial.",
  },
  // 7.4-B2.3: texto del asistente cuando la recomendación es TENTATIVA (P2):
  // reemplaza la introducción para no presentarla con la misma seguridad.
  tentativa: {
    // Aprobado (17/12/2026).
    [MOTIVOS_TENTATIVA.INFORMACION_INSUFICIENTE]: "No tengo suficiente información sobre estos vinos para saber cuál encaja mejor con lo que pediste.",
    // Aprobado (17/12/2026). Solo se usa si TODOS los vinos fueron evaluados.
    [MOTIVOS_TENTATIVA.ENCAJE_BAJO]: "Ninguno de los vinos de tu cava parece encajar demasiado bien con lo que buscás. Si igualmente querés abrir uno, consideraría esta opción.",
    // Aprobado (18/12/2026): la tentativa es un vino que quedó fuera de la
    // evaluación (no se afirma que fue analizado).
    [MOTIVOS_TENTATIVA.NO_EVALUADO]: "No encontré un buen encaje entre los vinos que pude analizar. Podrías considerar esta botella, aunque todavía no pude evaluar si es adecuada para lo que buscás.",
  },
});

export const AVISOS = Object.freeze({
  sinIA: { codigo: "sin_ia", texto: "Por ahora no puedo interpretar mensajes escritos." },
  // 7.4-B2.3: reemplaza a sin_evaluacion («todavía no evalúo…»). Aprobado
  // (redacción final del 18/12/2026).
  evaluacionNoDisponible: { codigo: "evaluacion_no_disponible", texto: "No pude evaluar tu pedido en este momento, pero puedo sugerirte qué abrir de tu cava." },
  // Aprobado (17/12/2026).
  coberturaParcial: { codigo: "cobertura_parcial", texto: "No pude evaluar todos los vinos de tu cava. Esta sugerencia se basa en los que pude analizar." },
});

// body → { ok: true, turno: { sesionId, texto, puerta } } | { ok: false, codigo, mensaje }
export function validarTurno(body) {
  const mal = (codigo, mensaje) => ({ ok: false, codigo, mensaje });
  const t = body?.texto;
  if (t !== undefined && t !== null && typeof t !== "string") return mal("texto_invalido", "El mensaje debe ser texto.");
  const texto = typeof t === "string" && t.trim() ? t.trim() : null;
  if (texto && texto.length > MAX_TEXTO) return mal("texto_demasiado_largo", `El mensaje no puede superar los ${MAX_TEXTO} caracteres.`);
  const p = body?.puerta;
  if (p !== undefined && p !== null && !PUERTAS_CHIP.includes(p)) return mal("puerta_invalida", "Opción no válida.");
  const puerta = p ?? null;
  if (!texto && !puerta) return mal("turno_vacio", "Escribí un mensaje o elegí una opción.");
  const s = body?.sesionId;
  if (s !== undefined && s !== null && (typeof s !== "string" || !UUID.test(s))) return mal("sesion_invalida", "Identificador de conversación no válido.");
  for (const k of ["restriccion", "itemId", "wineId", "modo", "consulta"]) {
    if (body?.[k] !== undefined) return mal("turno_invalido", `«${k}» no forma parte de un turno.`);
  }
  return { ok: true, turno: { sesionId: s ? s.toLowerCase() : null, texto, puerta } };
}

// Rol del usuario, sin rechazar viewers (los permisos son por intención).
export async function leerRol(userClient, userId) {
  try {
    const { data, error } = await userClient.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (error) return { ok: false, status: 503, cuerpo: { error: "No se pudo verificar tu perfil", codigo: "perfil_no_disponible" } };
    if (!data?.role) return { ok: false, status: 403, cuerpo: { error: "No encontramos tu perfil.", codigo: "perfil_no_encontrado" } };
    return { ok: true, rol: data.role };
  } catch {
    return { ok: false, status: 503, cuerpo: { error: "No se pudo verificar tu perfil", codigo: "perfil_no_disponible" } };
  }
}

const RESPUESTA_POR_ERROR = Object.freeze({
  qt_turno_en_curso: [409, "turno_en_curso", "Hay otro mensaje en curso en esta conversación. Esperá la respuesta y probá de nuevo."],
  qt_sesion_inactiva: [409, "sesion_inactiva", "Esta conversación ya terminó. Empezá una nueva."],
  qt_sesion_no_encontrada: [404, "sesion_no_encontrada", "No encontramos esa conversación."],
  qt_sesion_incompatible: [409, "sesion_incompatible", "Esa consulta no es una conversación de «¿Qué tomo?»."],
  qt_sin_cava: [403, "sin_cava", "Tu cuenta no tiene una cava propia."],
  qt_perfil_no_encontrado: [403, "perfil_no_encontrado", "No encontramos tu perfil."],
});

// deps: { userClient, admin (fn → cliente service_role), userId, rol, turno,
//         interprete, evaluador, respondedor, prepararCava, correrMotorCava,
//         ahora }
// → { status, cuerpo }
export async function atenderTurno(deps) {
  const {
    userClient, admin, userId, rol, turno, interprete = interpreteSinIA, evaluador = evaluadorSinIA,
    respondedor = respondedorSinIA, prepararCava, correrMotorCava, ahora = () => Date.now(),
  } = deps;

  // --- Sesión y últimos turnos -------------------------------------------------
  let ctx;
  let revisionEsperada = null;
  let turnos = [];
  if (turno.sesionId) {
    const l = await leerSesion(userClient, turno.sesionId);
    if (!l.ok) return { status: 503, cuerpo: { error: l.error.mensaje, codigo: "sesion_no_disponible" } };
    const s = l.sesion;
    if (!s || s.user_id !== userId) return { status: 404, cuerpo: { error: "No encontramos esa conversación.", codigo: "sesion_no_encontrada" } };
    if (s.status !== "active") return { status: 409, cuerpo: { error: "Esta conversación ya terminó. Empezá una nueva.", codigo: "sesion_inactiva" } };
    if (!esContextoConversacion(s.context)) return { status: 409, cuerpo: { error: "Esa consulta no es una conversación de «¿Qué tomo?».", codigo: "sesion_incompatible" } };
    const lt = await leerTurnos(userClient, s.id, TURNOS_PARA_INTERPRETE);
    if (!lt.ok) return { status: 503, cuerpo: { error: lt.error.mensaje, codigo: "sesion_no_disponible" } };
    turnos = lt.turnos;
    const ultimo = turnos[0] ? Date.parse(turnos[0].created_at) : NaN;
    if (Number.isFinite(ultimo) && ahora() - ultimo > INACTIVIDAD_MS) {
      return { status: 409, cuerpo: { error: "Esta conversación ya terminó. Empezá una nueva.", codigo: "sesion_inactiva" } };
    }
    ctx = normalizarContexto(s.context);
    revisionEsperada = s.context.revision;
  } else {
    ctx = contextoInicial(turno.puerta ?? "open");
  }

  // --- Interpretación ----------------------------------------------------------
  const estado = estadoSesionPublico(ctx);
  const historial = [...turnos].reverse().map((t) => ({ rol: t.role, texto: t.content ?? null, puerta: t.door }));
  const interp = await interpretar({ interprete, texto: turno.texto, puerta: turno.puerta, estado, turnos: historial });

  // --- Respuesta (sin escribir nada) --------------------------------------------
  const r = interp.ok
    ? await resolver({ interp: interp.valor, rol, userClient, userId, ctx, prepararCava, correrMotorCava, turno, evaluador, respondedor, historial })
    : degradado(turno, ctx);
  if (r.fallo) return r.fallo; // errores transitorios (motor): no se registra nada

  // --- Confirmación atómica -----------------------------------------------------
  const puerta = r.puerta;
  const datos = {
    user_id: userId,
    session_id: turno.sesionId,
    revision_esperada: revisionEsperada,
    sesion_nueva: { mode: turno.puerta ?? "open", engine_version: VERSION_TURNO, model: null },
    context: siguienteContexto(ctx, { puerta }),
    usuario: { content: turno.texto, interpretation: interp.ok ? interp.valor : null, door: puerta },
    asistente: {
      content: r.texto.slice(0, MAX_RESPUESTA),
      door: puerta,
      status: r.estado === "error" ? "error" : r.estado === "degradado" || r.degradado ? "degraded" : "ok",
      error_code: r.codigoError ?? null,
      ...usoDeIA(r.registroIA, r.tareaIA),
    },
    items: (r.recomendaciones || []).map((x) => ({
      position: x.posicion,
      relationship: x.relationship,
      wine_id: x.candidato.wineId,
      wine_identity: x.candidato.identidad,
      signals: r.evaluacion ? { ...(x.signals ?? {}), evaluacion: r.evaluacion } : (x.signals ?? {}),
      // 7.4-B2.2 (C): la explicación que se presentó queda junto a su
      // evidencia, para que el historial muestre exactamente lo que se vio.
      grounding: explicacionPresentada(x),
    })),
  };
  const w = await registrarTurno(admin(), datos);
  if (!w.ok) {
    const conocido = RESPUESTA_POR_ERROR[w.codigo];
    if (conocido) return { status: conocido[0], cuerpo: { error: conocido[2], codigo: conocido[1] } };
    return { status: 503, cuerpo: { error: "No se pudo guardar la conversación. Probá de nuevo.", codigo: "persistencia_error" } };
  }
  const res = w.resultado;
  const itemPorPosicion = new Map((res.items || []).map((i) => [Number(i.position), i]));

  return {
    status: 200,
    cuerpo: {
      version: VERSION_SALIDA_TURNO,
      sesionId: res.session_id,
      turno: res.turno_asistente,
      estado: r.estado,
      resultado: r.resultado,
      puerta,
      interpretacion: interp.ok ? interp.valor : null,
      recomendaciones: (r.recomendaciones || []).map((x) => ({
        itemId: itemPorPosicion.get(x.posicion)?.id ?? null,
        posicion: x.posicion,
        rol: x.posicion === 1 ? "principal" : "alternativa",
        wineId: x.candidato.wineId,
        vino: x.candidato.identidad,
        // 7.4-B2.2 (A): explicación individual de cada vino.
        explicacion: x.explicacion,
        relacion: x.relationship,
        disponible: x.candidato.disponibilidad.disponible,
        stock: x.candidato.disponibilidad.stock,
        favorito: x.candidato.favorito,
        consumidoAntes: x.candidato.historial.consumidoAntes,
        vecesConsumido: x.candidato.historial.veces,
        exploracion: Boolean(x.signals?.exploracion),
        // 7.4-B2.3 (aditivo): nivel de encaje y carácter tentativo.
        ...(x.signals?.encaje ? { encaje: { nivel: x.signals.encaje.nivel, tentativa: Boolean(x.signals.encaje.tentativa) } } : {}),
        inciertas: (x.candidato.coincidenciasInciertas || [])
          .filter((c) => c.origen === "temporal" && c.alcance?.tipo === "grape")
          .map((c) => ({ clave: c.alcance.clave, coincidencia: c.coincidencia })),
      })),
      afirmaciones: r.afirmaciones || [],
      descubrimiento: [],
      accionPendiente: null,
      seleccion: null,
      accionesEjecutadas: [],
      estadoSesion: estadoSesionPublico(res.context),
      avisos: r.avisos || [],
      texto: r.texto,
    },
  };
}

// 7.4-B2.2 (B): introducción del asistente cuando recomienda. No nombra vinos
// ni repite explicaciones: eso lo muestra cada recomendación.
export function introDeRecomendacion(cantidad) {
  if (cantidad <= 1) return "Esta es la botella de tu cava que te propongo.";
  return `Te propongo esta botella de tu cava, y ${cantidad === 2 ? "una alternativa" : "dos alternativas"} por si preferís otra.`;
}

// 7.4-B2.2 (C): grounding del ítem con la explicación presentada. Se guarda en
// la columna jsonb existente (recommendation_items.grounding), sin migración.
function explicacionPresentada(x) {
  const base = x.grounding && typeof x.grounding === "object" && !Array.isArray(x.grounding) ? x.grounding : {};
  return { ...base, explicacion: x.explicacion };
}

// 7.4-B2.3: métricas de la llamada de IA (evaluación o, desde B2.4, pregunta)
// para el turno del asistente
// (columnas de recommendation_turns). Nunca contenido. Sin llamada → nada.
// Fallas previas al envío (pedido inválido, entrada excedida, llamadas del
// turno agotadas) no llegan al proveedor: no cuentan como llamada.
const SIN_ENVIO = new Set([CODIGOS_IA.PEDIDO_INVALIDO, CODIGOS_IA.ENTRADA_EXCEDIDA, CODIGOS_IA.LLAMADAS_EXCEDIDAS]);
function usoDeIA(reg, tarea = "evaluacion") {
  if (!reg || typeof reg !== "object" || SIN_ENVIO.has(reg.codigo)) return {};
  const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  return {
    ai_calls: 1,
    input_tokens: entero(reg.tokensEntrada),
    output_tokens: entero(reg.tokensSalida),
    cost_usd: Number.isFinite(reg.costoUsd) && reg.costoUsd >= 0 ? reg.costoUsd : 0,
    latency_ms: entero(reg.latenciaMs),
    ai_detail: [{
      tarea,
      modelo: typeof reg.modelo === "string" ? reg.modelo : null,
      prompt: typeof reg.prompt === "string" ? reg.prompt : null,
      estado: reg.estado === "ok" ? "ok" : "error",
      codigo: typeof reg.codigo === "string" ? reg.codigo : null,
      tokensEntrada: entero(reg.tokensEntrada),
      tokensSalida: entero(reg.tokensSalida),
    }],
  };
}

// Texto libre sin interpretación (IA desactivada o salida inválida).
function degradado(turno, ctx) {
  return {
    estado: "degradado",
    resultado: "informa_estado",
    puerta: turno.puerta ?? ctx.puerta_actual ?? "open",
    texto: TEXTOS.degradado,
    avisos: [AVISOS.sinIA],
  };
}

function informa(puerta, texto, extra = {}) {
  return { estado: "ok", resultado: "informa_estado", puerta, texto, ...extra };
}

async function resolver({ interp, rol, userClient, userId, ctx, prepararCava, correrMotorCava, turno, evaluador, respondedor, historial }) {
  const intencion = interp.intenciones[0];
  const puerta = interp.puerta ?? ({ elegir: "cellar", maridar: "food", descubrir: "discovery" }[intencion] ?? ctx.puerta_actual ?? "open");

  if (interp.requiereAclaracion) {
    return { estado: "aclaracion", resultado: "aclara", puerta, texto: interp.pregunta };
  }
  switch (intencion) {
    case "elegir":
      if (!ROLES_CON_CAVA.includes(rol)) return informa(puerta, TEXTOS.sinCava);
      return recomendarDeLaCava({ interp, userClient, userId, ctx, prepararCava, correrMotorCava, puerta, turno, evaluador, respondedor });
    case "maridar":
      return informa(puerta, TEXTOS.comidaNoDisponible);
    case "descubrir":
      return informa(puerta, TEXTOS.descubrirNoDisponible);
    case "aprender":
    case "comparar":
      if (!preguntasHabilitadas(respondedor)) return informa(puerta, TEXTOS.preguntasNoDisponibles);
      return responderPreguntaGeneral({ puerta, turno, respondedor, historial });
    case "accion":
      return informa(puerta, TEXTOS.accionNoDisponible);
    default:
      return informa(puerta, TEXTOS.otro);
  }
}

// 7.4-B2.4: pregunta o comparación general. No lee ni recibe datos de la cava.
async function responderPreguntaGeneral({ puerta, turno, respondedor, historial }) {
  const p = await responderPregunta({ respondedor, pregunta: turno.texto, historial });
  const ia = { registroIA: p.registro, tareaIA: "pregunta" };
  if (!p.ok) {
    return { estado: "degradado", resultado: "informa_estado", puerta, texto: TEXTOS.preguntaFallida, codigoError: p.codigo, ...ia };
  }
  const aclaracion = TEXTOS.aclaracionPregunta[p.alcance];
  return {
    estado: "ok",
    resultado: "responde",
    puerta,
    texto: aclaracion ? `${aclaracion} ${p.texto}` : p.texto,
    afirmaciones: [{ categoria: "general", tipo: "respuesta", fuente: "conocimiento_general", texto: p.texto }],
    ...ia,
  };
}

async function recomendarDeLaCava({ interp, userClient, userId, ctx, prepararCava, correrMotorCava, puerta, turno, evaluador, respondedor }) {
  const c = await construirContexto(userClient, userId);
  // Error de lectura ≠ cava vacía (QT-16): se informa el error, sin recomendar.
  if (!c.ok) {
    return { estado: "error", resultado: "error", puerta, texto: TEXTOS.errorLectura, codigoError: "contexto_no_disponible" };
  }
  const prep = prepararCava(c.contexto, temporalDeFiltros(ctx.cava.filtros));
  if (!prep?.ok) return { fallo: { status: 500, cuerpo: { error: "No se pudo preparar la recomendación", codigo: "seleccion_error" } } };
  if (prep.sinCandidatos) {
    const motivo = prep.sinCandidatos.motivo;
    const texto = TEXTOS.sinCandidatos[motivo] ?? TEXTOS.sinCandidatos.excluidos_por_restriccion;
    // 7.4-B2.4 (D1): solo se invita a preguntar si se puede responder.
    const invita = interp.origen === "texto" && preguntasHabilitadas(respondedor);
    return {
      estado: "sin_candidatos",
      resultado: "informa_estado",
      puerta,
      texto: invita ? `${texto} ${TEXTOS.invitacionPreguntas}` : texto,
    };
  }

  // 7.4-B2.3: evaluación del encaje, solo para pedidos escritos (un chip no
  // trae criterio y no llama al evaluador). Nunca lanza.
  let ev = null;
  if (interp.origen === "texto") {
    ev = await evaluarEncaje({ evaluador, pedido: turno?.texto ?? "", candidatos: prep.entrada.candidatos, biblioteca: c.contexto.biblioteca });
  }
  const aplicada = ev?.estado === ESTADOS_EVALUACION.APLICADA;
  const m = await correrMotorCava(aplicada ? { ...prep, entrada: { ...prep.entrada, encaje: ev.encaje } } : prep);
  if (!m.ok) return { fallo: { status: m.status, cuerpo: m.cuerpo } };

  const recs = m.valor.recomendaciones;
  const afirmaciones = recs.flatMap((x) => [
    ...(x.grounding?.afirmaciones || []).map((a) => ({
      categoria: "verificado",
      tipo: a.tipo,
      fuente: a.fuente ?? null,
      wineId: x.candidato.wineId,
      texto: textoDeAfirmacion(a),
    })),
    // 7.4-B2.3: razones de encaje (conocimiento general sobre el vino).
    ...(x.grounding?.razones || []).map((rz) => ({
      categoria: "general",
      tipo: "encaje",
      fuente: "evaluacion_encaje",
      wineId: x.candidato.wineId,
      texto: rz.texto,
    })),
  ]);

  // Texto y avisos según la evaluación.
  const tentativa = recs[0]?.signals?.encaje?.tentativa ? recs[0].signals.encaje.motivoTentativa : null;
  // 7.4-B2.2 (B): introducción breve. Nombres y explicaciones van en cada
  // recomendación (tarjetas), sin repetirlos en el texto.
  const texto = tentativa ? TEXTOS.tentativa[tentativa] : introDeRecomendacion(recs.length);
  const avisos = [];
  if (ev && ev.estado === ESTADOS_EVALUACION.NO_DISPONIBLE) avisos.push(AVISOS.evaluacionNoDisponible);
  if (aplicada && ev.cobertura.evaluados < ev.cobertura.elegibles && tentativa !== MOTIVOS_TENTATIVA.NO_EVALUADO) {
    avisos.push(AVISOS.coberturaParcial);
  }

  return {
    estado: "ok",
    resultado: "recomienda",
    puerta,
    recomendaciones: recs,
    afirmaciones,
    texto,
    avisos,
    ...(ev?.estado === ESTADOS_EVALUACION.NO_DISPONIBLE ? { degradado: true, codigoError: String(ev.codigo).slice(0, 100) } : {}),
    ...(ev ? {
      registroIA: ev.registro,
      evaluacion: {
        version: VERSION_EVALUACION,
        estado: ev.estado,
        cobertura: { ...ev.cobertura },
        // cliente_ia: pasó por el cliente de B1 (en B2.3, solo con el proveedor
        // simulado); sin_registro: evaluador sin cliente (doble o sin IA).
        origen: ev.registro ? "cliente_ia" : "sin_registro",
        modelo: typeof ev.registro?.modelo === "string" ? ev.registro.modelo : null,
        ...(ev.estado === ESTADOS_EVALUACION.NO_DISPONIBLE ? { codigo: String(ev.codigo).slice(0, 100) } : {}),
      },
    } : {}),
  };
}
