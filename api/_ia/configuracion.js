// =============================================================================
// Etapa 7.4 — B1: configuración de la IA de «¿Qué tomo?» (solo servidor).
// =============================================================================
// Lee y valida variables de entorno. NO define modelos ni precios por
// defecto: los modelos se eligen antes de B2 y los precios se cargan
// verificados, por eso sin ellos la IA queda deshabilitada (no hay gasto sin
// tope calculable). Nunca lanza: devuelve la configuración o el motivo por
// el que la IA está deshabilitada, y la app degrada al flujo sin IA.
//
// Variables (ninguna está configurada en Vercel en B1):
//   QT_IA_HABILITADA                 "true" para habilitar (default: apagada)
//   ANTHROPIC_API_KEY                clave (la misma variable que identify-wine)
//   QT_IA_MODELO_INTERPRETE          id de modelo para interpretar el mensaje
//   QT_IA_MODELO_REDACTOR            id de modelo para evaluar y redactar
//   QT_IA_PRECIOS                    JSON { "<modelo>": { entrada, salida,
//                                    cacheLectura?, cacheEscritura? } } en
//                                    US$ por millón de tokens
//   QT_IA_TIEMPO_LIMITE_MS           default 20000
//   QT_IA_MAX_TOKENS_INTERPRETE      default 400
//   QT_IA_MAX_TOKENS_REDACTOR        default 900
//   QT_IA_MAX_CARACTERES_ENTRADA     default 32000 (≈ 8000 tokens; el
//                                    conteo exacto lo informa el proveedor)
//   QT_IA_LLAMADAS_POR_TURNO         default 2
//   QT_IA_TURNOS_USUARIO_DIA         default 40
//   QT_IA_TURNOS_USUARIO_MES         default 400
//   QT_IA_TOPE_GLOBAL_MES_USD        default 50
//   QT_IA_AVISO_GLOBAL_PORCENTAJE    default 80
//   QT_IA_CORTE_GLOBAL_PORCENTAJE    default 95 (7.4-B2.1): corte PREVENTIVO del
//                                    tope global; no es una garantía absoluta
//                                    (ver limites.js → evaluarCuota)
//   QT_IA_ZONA_HORARIA               default America/Argentina/Buenos_Aires
// =============================================================================

export const TAREAS = Object.freeze(["interprete", "redactor"]);

export const MOTIVOS_DESHABILITADA = Object.freeze({
  APAGADA: "ia_deshabilitada",
  SIN_CLAVE: "ia_sin_clave",
  SIN_MODELO: "ia_sin_modelo",
  SIN_PRECIOS: "ia_sin_precios",
  INVALIDA: "ia_configuracion_invalida",
});

export const LIMITES_POR_DEFECTO = Object.freeze({
  tiempoLimiteMs: 20000,
  maxTokensInterprete: 400,
  maxTokensRedactor: 900,
  maxCaracteresEntrada: 32000,
  llamadasPorTurno: 2,
  turnosUsuarioDia: 40,
  turnosUsuarioMes: 400,
  topeGlobalMesUsd: 50,
  avisoGlobalPorcentaje: 80,
  corteGlobalPorcentaje: 95,
  zonaHoraria: "America/Argentina/Buenos_Aires",
});

// [variable, clave, mínimo, máximo, entero]
const NUMERICAS = [
  ["QT_IA_TIEMPO_LIMITE_MS", "tiempoLimiteMs", 1000, 60000, true],
  ["QT_IA_MAX_TOKENS_INTERPRETE", "maxTokensInterprete", 50, 4000, true],
  ["QT_IA_MAX_TOKENS_REDACTOR", "maxTokensRedactor", 50, 4000, true],
  ["QT_IA_MAX_CARACTERES_ENTRADA", "maxCaracteresEntrada", 1000, 200000, true],
  ["QT_IA_LLAMADAS_POR_TURNO", "llamadasPorTurno", 1, 4, true],
  ["QT_IA_TURNOS_USUARIO_DIA", "turnosUsuarioDia", 0, 10000, true],
  ["QT_IA_TURNOS_USUARIO_MES", "turnosUsuarioMes", 0, 100000, true],
  ["QT_IA_TOPE_GLOBAL_MES_USD", "topeGlobalMesUsd", 0, 10000, false],
  ["QT_IA_AVISO_GLOBAL_PORCENTAJE", "avisoGlobalPorcentaje", 1, 100, true],
  ["QT_IA_CORTE_GLOBAL_PORCENTAJE", "corteGlobalPorcentaje", 50, 100, true],
];

const MODELO = /^[A-Za-z0-9._:-]{1,100}$/;

function zonaValida(z) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

function leerPrecios(texto, modelos, errores) {
  let crudo;
  try {
    crudo = JSON.parse(texto);
  } catch {
    errores.push("QT_IA_PRECIOS no es JSON válido.");
    return null;
  }
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) {
    errores.push("QT_IA_PRECIOS debe ser un objeto por modelo.");
    return null;
  }
  const precios = {};
  for (const m of new Set(modelos)) {
    const p = crudo[m];
    if (!p || typeof p !== "object") {
      errores.push(`QT_IA_PRECIOS no tiene precios para ${m}.`);
      continue;
    }
    const num = (v, opcional) => (v === undefined && opcional ? null : Number.isFinite(v) && v >= 0 && v < 1000 ? v : NaN);
    const fila = {
      entrada: num(p.entrada, false),
      salida: num(p.salida, false),
      cacheLectura: num(p.cacheLectura, true),
      cacheEscritura: num(p.cacheEscritura, true),
    };
    if (Object.values(fila).some((v) => Number.isNaN(v))) {
      errores.push(`QT_IA_PRECIOS de ${m}: valores no válidos (US$ por millón, entre 0 y 1000).`);
      continue;
    }
    precios[m] = fila;
  }
  return precios;
}

// → { habilitada: true, clave, modelos, precios, limites }
// | { habilitada: false, motivo, errores, limites }
// La clave nunca sale de este objeto hacia respuestas ni registros:
// configuracionPublica() la omite.
export function leerConfiguracionIA(entorno = {}) {
  const errores = [];
  const limites = { ...LIMITES_POR_DEFECTO };
  for (const [variable, clave, min, max, entero] of NUMERICAS) {
    const v = entorno[variable];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const n = Number(String(v).trim());
    if (!Number.isFinite(n) || n < min || n > max || (entero && !Number.isInteger(n))) {
      errores.push(`${variable} debe ser ${entero ? "un entero" : "un número"} entre ${min} y ${max}.`);
      continue;
    }
    limites[clave] = n;
  }
  const zona = entorno.QT_IA_ZONA_HORARIA;
  if (zona !== undefined && String(zona).trim() !== "") {
    if (zonaValida(String(zona).trim())) limites.zonaHoraria = String(zona).trim();
    else errores.push("QT_IA_ZONA_HORARIA no es una zona horaria válida.");
  }
  Object.freeze(limites);

  const deshabilitada = (motivo) => ({ habilitada: false, motivo, errores: [...errores], limites });

  if (String(entorno.QT_IA_HABILITADA ?? "").trim().toLowerCase() !== "true") return deshabilitada(MOTIVOS_DESHABILITADA.APAGADA);
  if (errores.length) return deshabilitada(MOTIVOS_DESHABILITADA.INVALIDA);

  const clave = String(entorno.ANTHROPIC_API_KEY ?? "").trim();
  if (!clave) return deshabilitada(MOTIVOS_DESHABILITADA.SIN_CLAVE);

  const modelos = {
    interprete: String(entorno.QT_IA_MODELO_INTERPRETE ?? "").trim(),
    redactor: String(entorno.QT_IA_MODELO_REDACTOR ?? "").trim(),
  };
  for (const [tarea, m] of Object.entries(modelos)) {
    if (!m) return deshabilitada(MOTIVOS_DESHABILITADA.SIN_MODELO);
    if (!MODELO.test(m)) {
      errores.push(`Modelo de ${tarea} no válido.`);
      return deshabilitada(MOTIVOS_DESHABILITADA.INVALIDA);
    }
  }

  const textoPrecios = String(entorno.QT_IA_PRECIOS ?? "").trim();
  if (!textoPrecios) return deshabilitada(MOTIVOS_DESHABILITADA.SIN_PRECIOS);
  const precios = leerPrecios(textoPrecios, Object.values(modelos), errores);
  if (errores.length || !precios) return deshabilitada(MOTIVOS_DESHABILITADA.INVALIDA);

  return { habilitada: true, clave, modelos: Object.freeze(modelos), precios: Object.freeze(precios), limites };
}

// Vista sin secretos (para diagnósticos y pruebas).
export function configuracionPublica(config) {
  const { clave: _omitida, ...resto } = config || {};
  return resto;
}
