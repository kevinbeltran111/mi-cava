// =============================================================================
// Etapa 7.4-B2.1: estado de una conversación de «¿Qué tomo?» (context v2).
// =============================================================================
// Vive en recommendation_sessions.context. Se distingue del contexto de la
// versión estructurada de «Elegir de mi cava» por version_contexto = 2; las
// sesiones viejas no se mezclan con la conversación (qt_sesion_incompatible).
//
//   {
//     version_contexto: 2,
//     entrada:          "que_tomo",
//     puerta_actual:    "cellar" | "food" | "discovery" | "open",
//     comun:            { excluidos: [wineId] }      exclusiones de la sesión (B3)
//     cava:             { filtros: [...] }           filtros de la sesión (forma de refinamiento.js)
//     comida:           null                          estado de la comida (B4)
//     descubrimiento:   { nivel: 1 }                  nivel de exploración (B5)
//     revision:         n   ← la fija qt_registrar_turno (control de concurrencia)
//     tanda:            n   ← la fija qt_registrar_turno (última tanda con ítems)
//   }
//
// En B2.1 solo cambia puerta_actual: comun, cava, comida y descubrimiento
// quedan con sus valores iniciales (los completan B3, B4 y B5). Nunca guarda
// datos de la biblioteca ni texto del usuario.
// =============================================================================

import { describirFiltros } from "./refinamiento.js";

export const VERSION_CONTEXTO = 2;
export const PUERTAS = Object.freeze(["cellar", "food", "discovery", "open"]);
export const PUERTAS_CHIP = Object.freeze(["cellar", "food", "discovery"]);
export const NIVEL_EXPLORACION_INICIAL = 1;

const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function contextoInicial(puerta) {
  return {
    version_contexto: VERSION_CONTEXTO,
    entrada: "que_tomo",
    puerta_actual: PUERTAS.includes(puerta) ? puerta : "open",
    comun: { excluidos: [] },
    cava: { filtros: [] },
    comida: null,
    descubrimiento: { nivel: NIVEL_EXPLORACION_INICIAL },
  };
}

// ¿Es el contexto de una conversación (y no el de la versión estructurada)?
export function esContextoConversacion(ctx) {
  return esObjeto(ctx) && ctx.version_contexto === VERSION_CONTEXTO && Number.isInteger(ctx.revision) && ctx.revision >= 0;
}

// Normaliza un contexto v2 leído de la base: lo que falte o venga con otra
// forma vuelve a su valor inicial (nunca se inventa contenido).
export function normalizarContexto(ctx) {
  const base = contextoInicial(ctx?.puerta_actual);
  const excluidos = Array.isArray(ctx?.comun?.excluidos) ? ctx.comun.excluidos.filter((x) => typeof x === "string") : [];
  const filtros = Array.isArray(ctx?.cava?.filtros)
    ? ctx.cava.filtros.filter((f) => f && typeof f.tipo === "string" && typeof f.clave === "string").map((f) => ({ tipo: f.tipo, clave: f.clave }))
    : [];
  const nivel = Number.isInteger(ctx?.descubrimiento?.nivel) && ctx.descubrimiento.nivel >= 0 && ctx.descubrimiento.nivel <= 2
    ? ctx.descubrimiento.nivel
    : NIVEL_EXPLORACION_INICIAL;
  return {
    ...base,
    comun: { excluidos },
    cava: { filtros },
    comida: esObjeto(ctx?.comida) ? ctx.comida : null,
    descubrimiento: { nivel },
    ...(Number.isInteger(ctx?.revision) ? { revision: ctx.revision } : {}),
    ...(Number.isInteger(ctx?.tanda) ? { tanda: ctx.tanda } : {}),
  };
}

// Contexto que se envía a qt_registrar_turno: el vigente con la puerta del
// turno. Sin revision ni tanda: las fija la base.
export function siguienteContexto(ctx, { puerta }) {
  const { revision: _r, tanda: _t, ...resto } = normalizarContexto(ctx);
  return { ...resto, puerta_actual: PUERTAS.includes(puerta) ? puerta : resto.puerta_actual };
}

// estadoSesion de la SalidaTurno (lo que ve la pantalla).
export function estadoSesionPublico(ctx) {
  const c = normalizarContexto(ctx);
  return {
    revision: Number.isInteger(ctx?.revision) ? ctx.revision : null,
    puerta_actual: c.puerta_actual,
    excluidos: [...c.comun.excluidos],
    filtros: describirFiltros(c.cava.filtros),
    comida: c.comida,
    comidaAplicada: false,
    descubrimiento: { nivel: c.descubrimiento.nivel },
  };
}
