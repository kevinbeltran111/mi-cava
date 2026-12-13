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
// Fuera de B2.1: preferencias positivas, exclusiones y referencias (B3),
// comida (B4), descubrimiento (B5), preguntas enológicas (B2.4), evaluación
// del encaje (B2.3) y la IA real (B2.5).
// =============================================================================

import { construirContexto } from "./contexto.js";
import { textoDeAfirmacion } from "./motor_cellar.js";
import { temporalDeFiltros } from "./refinamiento.js";
import { leerSesion, leerTurnos, registrarTurno } from "./sesiones.js";
import {
  PUERTAS_CHIP, contextoInicial, esContextoConversacion, normalizarContexto, siguienteContexto, estadoSesionPublico,
} from "./estado.js";
import { interpretar, interpreteSinIA } from "./interprete.js";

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
});

export const AVISOS = Object.freeze({
  sinIA: { codigo: "sin_ia", texto: "Por ahora no puedo interpretar mensajes escritos." },
  sinEvaluacion: { codigo: "sin_evaluacion", texto: "Elegí con tu historial; todavía no evalúo el estilo de lo que pediste." },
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
//         interprete, prepararCava, correrMotorCava, ahora }
// → { status, cuerpo }
export async function atenderTurno(deps) {
  const { userClient, admin, userId, rol, turno, interprete = interpreteSinIA, prepararCava, correrMotorCava, ahora = () => Date.now() } = deps;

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
    ? await resolver({ interp: interp.valor, rol, userClient, userId, ctx, prepararCava, correrMotorCava, turno })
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
      status: r.estado === "error" ? "error" : r.estado === "degradado" ? "degraded" : "ok",
      error_code: r.codigoError ?? null,
    },
    items: (r.recomendaciones || []).map((x) => ({
      position: x.posicion,
      relationship: x.relationship,
      wine_id: x.candidato.wineId,
      wine_identity: x.candidato.identidad,
      signals: x.signals ?? {},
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

async function resolver({ interp, rol, userClient, userId, ctx, prepararCava, correrMotorCava, turno }) {
  const intencion = interp.intenciones[0];
  const puerta = interp.puerta ?? ({ elegir: "cellar", maridar: "food", descubrir: "discovery" }[intencion] ?? ctx.puerta_actual ?? "open");

  if (interp.requiereAclaracion) {
    return { estado: "aclaracion", resultado: "aclara", puerta, texto: interp.pregunta };
  }
  switch (intencion) {
    case "elegir":
      if (!ROLES_CON_CAVA.includes(rol)) return informa(puerta, TEXTOS.sinCava);
      return recomendarDeLaCava({ interp, userClient, userId, ctx, prepararCava, correrMotorCava, puerta, turno });
    case "maridar":
      return informa(puerta, TEXTOS.comidaNoDisponible);
    case "descubrir":
      return informa(puerta, TEXTOS.descubrirNoDisponible);
    case "aprender":
    case "comparar":
      return informa(puerta, TEXTOS.preguntasNoDisponibles);
    case "accion":
      return informa(puerta, TEXTOS.accionNoDisponible);
    default:
      return informa(puerta, TEXTOS.otro);
  }
}

async function recomendarDeLaCava({ interp, userClient, userId, ctx, prepararCava, correrMotorCava, puerta }) {
  const c = await construirContexto(userClient, userId);
  // Error de lectura ≠ cava vacía (QT-16): se informa el error, sin recomendar.
  if (!c.ok) {
    return { estado: "error", resultado: "error", puerta, texto: TEXTOS.errorLectura, codigoError: "contexto_no_disponible" };
  }
  const prep = prepararCava(c.contexto, temporalDeFiltros(ctx.cava.filtros));
  if (!prep?.ok) return { fallo: { status: 500, cuerpo: { error: "No se pudo preparar la recomendación", codigo: "seleccion_error" } } };
  if (prep.sinCandidatos) {
    const motivo = prep.sinCandidatos.motivo;
    return {
      estado: "sin_candidatos",
      resultado: "informa_estado",
      puerta,
      texto: TEXTOS.sinCandidatos[motivo] ?? TEXTOS.sinCandidatos.excluidos_por_restriccion,
    };
  }
  const m = await correrMotorCava(prep);
  if (!m.ok) return { fallo: { status: m.status, cuerpo: m.cuerpo } };

  const recs = m.valor.recomendaciones;
  const afirmaciones = recs.flatMap((x) => (x.grounding?.afirmaciones || []).map((a) => ({
    categoria: "verificado",
    tipo: a.tipo,
    fuente: a.fuente ?? null,
    wineId: x.candidato.wineId,
    texto: textoDeAfirmacion(a),
  })));
  // 7.4-B2.2 (B): introducción breve. Nombres y explicaciones van en cada
  // recomendación (tarjetas), sin repetirlos en el texto.
  const texto = introDeRecomendacion(recs.length);
  return {
    estado: "ok",
    resultado: "recomienda",
    puerta,
    recomendaciones: recs,
    afirmaciones,
    texto,
    avisos: interp.origen === "texto" ? [AVISOS.sinEvaluacion] : [],
  };
}
