// =============================================================================
// Etapa 7.4-B2.1: intérprete de «¿Qué tomo?» (contrato, validación y modo
// degradado). SIN IA: la IA real llega en B2.5, detrás de este mismo contrato.
// =============================================================================
// Un turno llega por un chip (puerta) o con texto libre:
//   * chip sin texto  → interpretación determinista de la puerta (no hace
//                        falta IA: el pedido es exactamente la puerta);
//   * texto           → lo interpreta `interprete` (inyectable). Sin IA, el
//                        texto NO se interpreta por palabras clave: el turno
//                        queda degradado y la respuesta lo informa.
//
// Interpretación (estructura CERRADA; se rechaza cualquier otra clave):
//   {
//     version:            1,
//     origen:             "chip" | "texto",
//     intenciones:        1 a 3 de INTENCIONES, sin repetir (la primera manda),
//     puerta:             "cellar" | "food" | "discovery" | "open" | null,
//     requiereAclaracion: boolean,
//     pregunta?:          texto de aclaración (hasta 300 caracteres)
//   }
// Nunca contiene identificadores (vinos, ítems, sesiones): el modelo no los
// recibe ni puede devolverlos (invariante sin_ids_del_modelo).
//
// interprete({ texto, puertaSugerida, estado, turnos }) →
//   { ok: true, valor: <interpretación sin `origen`> } | { ok: false, motivo }
// recibe el estado público de la sesión y los últimos turnos (rol, texto,
// puerta), nunca la biblioteca ni identificadores.
// =============================================================================

import { PUERTAS, PUERTAS_CHIP } from "./estado.js";

export const VERSION_INTERPRETACION = 1;
export const INTENCIONES = Object.freeze(["elegir", "maridar", "descubrir", "aprender", "comparar", "accion", "otro"]);
export const INTENCION_DE_PUERTA = Object.freeze({ cellar: "elegir", food: "maridar", discovery: "descubrir" });
export const MAX_PREGUNTA = 300;
export const MOTIVOS_DEGRADADO = Object.freeze({
  SIN_IA: "ia_no_disponible",
  INVALIDA: "interpretacion_invalida",
  ERROR: "interprete_error",
});

const CLAVES = new Set(["version", "origen", "intenciones", "puerta", "requiereAclaracion", "pregunta"]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function interpretacionDeChip(puerta) {
  return {
    version: VERSION_INTERPRETACION,
    origen: "chip",
    intenciones: [INTENCION_DE_PUERTA[puerta]],
    puerta,
    requiereAclaracion: false,
  };
}

// → { ok: true, valor } | { ok: false, motivo }
export function validarInterpretacion(x) {
  const mal = (motivo) => ({ ok: false, motivo });
  if (!esObjeto(x)) return mal("no es un objeto");
  for (const k of Object.keys(x)) if (!CLAVES.has(k)) return mal(`clave no permitida: ${k}`);
  if (x.version !== VERSION_INTERPRETACION) return mal("versión");
  if (x.origen !== "chip" && x.origen !== "texto") return mal("origen");
  if (!Array.isArray(x.intenciones) || x.intenciones.length < 1 || x.intenciones.length > 3) return mal("intenciones");
  if (!x.intenciones.every((i) => INTENCIONES.includes(i)) || new Set(x.intenciones).size !== x.intenciones.length) return mal("intenciones");
  if (x.puerta !== null && x.puerta !== undefined && !PUERTAS.includes(x.puerta)) return mal("puerta");
  if (typeof x.requiereAclaracion !== "boolean") return mal("requiereAclaracion");
  if (x.pregunta !== undefined && x.pregunta !== null) {
    if (typeof x.pregunta !== "string" || !x.pregunta.trim() || x.pregunta.length > MAX_PREGUNTA) return mal("pregunta");
    if (UUID.test(x.pregunta)) return mal("identificador en la pregunta");
  }
  if (x.requiereAclaracion && !(typeof x.pregunta === "string" && x.pregunta.trim())) return mal("aclaración sin pregunta");
  const valor = {
    version: VERSION_INTERPRETACION,
    origen: x.origen,
    intenciones: [...x.intenciones],
    puerta: x.puerta ?? null,
    requiereAclaracion: x.requiereAclaracion,
  };
  if (typeof x.pregunta === "string" && x.pregunta.trim()) valor.pregunta = x.pregunta.trim();
  return { ok: true, valor };
}

// Intérprete por defecto mientras la IA esté desactivada: no interpreta.
export async function interpreteSinIA() {
  return { ok: false, motivo: MOTIVOS_DEGRADADO.SIN_IA };
}

// → { ok: true, valor } | { ok: false, degradado: true, motivo }
export async function interpretar({ interprete = interpreteSinIA, texto, puerta, estado, turnos }) {
  if (!texto) {
    if (!PUERTAS_CHIP.includes(puerta)) return { ok: false, degradado: true, motivo: MOTIVOS_DEGRADADO.INVALIDA };
    return { ok: true, valor: interpretacionDeChip(puerta) };
  }
  let r;
  try {
    r = await interprete({ texto, puertaSugerida: puerta ?? null, estado, turnos });
  } catch {
    return { ok: false, degradado: true, motivo: MOTIVOS_DEGRADADO.ERROR };
  }
  if (!r || r.ok !== true) return { ok: false, degradado: true, motivo: r?.motivo || MOTIVOS_DEGRADADO.SIN_IA };
  const v = validarInterpretacion({ ...r.valor, origen: "texto" });
  if (!v.ok) return { ok: false, degradado: true, motivo: MOTIVOS_DEGRADADO.INVALIDA };
  return { ok: true, valor: v.valor };
}
