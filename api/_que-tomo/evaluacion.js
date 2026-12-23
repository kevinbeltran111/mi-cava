// =============================================================================
// Etapa 7.4-B2.3: evaluación del encaje de los vinos elegibles con el pedido.
// =============================================================================
// Contrato aprobado (claude/B2_3_7_4_PROPUESTA_TECNICA.md, versión
// consolidada del 17/12/2026):
//
//   * La lista cerrada de candidatos la decide prepararCellar (elegibilidad
//     determinista). El evaluador no puede agregar vinos ni tocar
//     restricciones: solo califica posiciones de esa lista.
//   * Al evaluador salen SOLO el pedido (texto libre del usuario) y atributos
//     del vino: nombre, bodega, varietal, añada, región, lugar y maridaje
//     sugerido. Nunca ids, favorito, puntuaciones, consumos, comentarios,
//     stock ni precio.
//   * Los candidatos se numeran 1..N en ORDEN DE CONFIANZA (compararConfianza),
//     sin decirle al evaluador qué significa ese orden. Así, «mismo nivel,
//     primero la posición menor» es exactamente la regla aprobada (P3):
//     encaje y después confianza personal.
//   * Cobertura: hasta MAX_CANDIDATOS_EVALUACION (40) y dentro de un
//     presupuesto fijo de caracteres. Si hay más elegibles, la selección
//     previa es por confianza (solución provisional aprobada) y el resto
//     queda «no_evaluado» (estado del servidor, nunca del evaluador).
//
// Respuesta del evaluador (estructura CERRADA, formato compacto aprobado P7):
//
//   { "v": 1,
//     "c": "presente" | "ausente",          ¿el pedido trae un criterio? (P1)
//     "e": "AMBN…",                          una letra por candidato enviado:
//                                            A alto, M medio, B bajo,
//                                            N sin información suficiente
//     "r": [[posicion, "razón"], …] }        razones OBLIGATORIAS, exactamente
//                                            para el conjunto que define
//                                            posicionesConRazon(e)
//
// Niveles que produce el servidor: alto | medio | bajo | no_evaluable (N) |
// no_evaluado (fuera de la cobertura). «no_evaluado» y «no_evaluable» nunca
// cuentan como mal encaje (orden: alto > medio > no evaluable/no evaluado >
// bajo).
//
// Estado de la razón por candidato:
//   valida               razón obligatoria presente y válida
//   invalida             razón obligatoria presente pero rechazada por
//                        contenido (largo, precio, afirmación personal, eco
//                        del pedido, datos de contacto)
//   sin_razon_por_diseno alto/medio fuera del conjunto obligatorio: conserva
//                        el nivel pero no puede presentarse
//   no_requerida         N, no_evaluado, o bajo fuera del conjunto
// Una razón obligatoria FALTANTE (o sobrante, o con forma inválida) invalida
// toda la evaluación: no es lo mismo que «sin razón por diseño».
//
// Los filtros de contenido son una red de seguridad, NO una garantía de que
// no haya afirmaciones personales inventadas: la barrera principal es que el
// evaluador no recibe datos personales estructurados.
//
// Nada de este módulo lanza ni escribe: evaluarEncaje devuelve siempre un
// resultado y la falla degrada a la regla actual.
// =============================================================================

import { compararConfianza } from "./motor_cellar.js";
import { NIVELES, RANGO_NIVEL, ESTADOS_RAZON } from "./encaje_niveles.js";

export { NIVELES, RANGO_NIVEL, ESTADOS_RAZON };

export const VERSION_EVALUACION = "enc-1";
export const VERSION_FORMATO = 1;
export const MAX_CANDIDATOS_EVALUACION = 40;
export const COBERTURA_MINIMA_OBJETIVO = 30;
export const MAX_RAZONES = 5;
export const MAX_RAZON = 120;
// Presupuesto de caracteres del bloque de candidatos (JSON). Junto con el
// mensaje de sistema y el pedido (≤ 1000) entra en QT_IA_MAX_CARACTERES_ENTRADA
// por defecto (32000); evaluacion_ia.js lo verifica.
export const PRESUPUESTO_CARACTERES_CANDIDATOS = 20000;
export const MAX_CAMPO = Object.freeze({ nombre: 80, bodega: 60, varietal: 60, region: 60, lugar: 60, maridaje: 120 });
export const COLUMNAS = Object.freeze(["n", "nombre", "bodega", "varietal", "anada", "region", "lugar", "maridaje_sugerido"]);

// Niveles, rango y estados de razón viven en encaje_niveles.js (lo comparten
// este módulo y motor_cellar.js sin dependencia circular).
const LETRA = Object.freeze({ A: NIVELES.ALTO, M: NIVELES.MEDIO, B: NIVELES.BAJO, N: NIVELES.NO_EVALUABLE });

export const ESTADOS_EVALUACION = Object.freeze({
  APLICADA: "aplicada",
  CRITERIO_AUSENTE: "criterio_ausente",
  NO_DISPONIBLE: "no_disponible",
});
export const CODIGOS_EVALUACION = Object.freeze({
  SIN_IA: "evaluacion_sin_ia",
  INVALIDA: "evaluacion_invalida",
  ERROR: "evaluacion_error",
  SIN_PRESENTABLE: "evaluacion_sin_razon_presentable",
});

const esObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CLAVE_ID = /(wine_?id|item_?id|sesion_?id|session_?id|user_?id)/i;
const PRECIO = /(?:US\$|U\$S|\$|ARS|USD)\s?\d|\d[\d.,]*\s?(?:pesos|d[oó]lares)\b/i;
const CONTACTO = /[^\s@]+@[^\s@]+\.[a-z]{2,}|\d[\d\s-]{6,}\d/i;
// Afirmaciones sobre la persona o su historial (red de seguridad; no exhaustiva).
const PERSONAL = new RegExp([
  "te gust", "te encant", "tu favorit", "tus favorit", "favorito tuyo", "puntuaste", "calificaste", "valoraste",
  "probaste", "tomaste", "bebiste", "abriste", "compraste", "pagaste", "te regalaron", "elegiste", "marcaste",
  "tus preferencias", "tu preferencia", "tu historial", "tus gustos", "tu gusto", "como te gusta", "lo que te gusta",
  "preferis", "soles tomar", "ya conoces", "ya conocés", "tu experiencia", "tus experiencias", "recordás", "recordas",
].map((s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "")).join("|"), "i");

const sinTildes = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const palabras = (s) => sinTildes(s).toLowerCase().replace(/[^a-z0-9ñ]+/g, " ").trim().split(/\s+/).filter(Boolean);

// Texto de un atributo: sin controles ni saltos de línea, espacios colapsados,
// comillas y barras invertidas reemplazadas por equivalentes tipográficos (no
// requieren escape JSON, así el largo serializado no se duplica), recortado.
// Los atributos los escribe el usuario (o la lectura de etiquetas): son DATOS
// no confiables y viajan dentro de JSON.
export function limpiarCampo(v, max) {
  if (v === null || v === undefined) return null;
  // eslint-disable-next-line no-control-regex
  const t = String(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/"/g, "”").replace(/\\/g, "/").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Pedido: sin controles ni saltos de línea (ya viene validado ≤ 1000
// caracteres). Se conserva el texto tal cual: viaja como dato JSON.
export function limpiarPedido(texto) {
  if (texto === null || texto === undefined) return "";
  // eslint-disable-next-line no-control-regex
  return String(texto).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}

// -----------------------------------------------------------------------------
// 1. Proyección y cobertura
// -----------------------------------------------------------------------------

// candidatos: los de prepararCellar (entrada.candidatos). biblioteca: la de
// contexto.js, solo para el maridaje sugerido (no está en el candidato).
// → { filas: [[n, nombre, bodega, varietal, anada, region, lugar, maridaje]],
//     posiciones: Map<n, wineId>, noEvaluados: [wineId], elegibles }
export function proyectarCandidatos(candidatos, biblioteca = [], {
  maxCandidatos = MAX_CANDIDATOS_EVALUACION,
  presupuestoCaracteres = PRESUPUESTO_CARACTERES_CANDIDATOS,
} = {}) {
  const maridajes = new Map((biblioteca || []).map((v) => [v.id, v.hechos?.maridajeSugerido ?? null]));
  const ordenados = [...(candidatos || [])].filter((c) => c.persistible && c.disponibilidad?.disponible).sort(compararConfianza);
  const filas = [];
  const posiciones = new Map();
  const noEvaluados = [];
  let usados = 2; // corchetes del arreglo
  let cerrado = false;
  for (const c of ordenados) {
    // Un candidato que no entra cierra la cobertura: los siguientes (menor
    // confianza) tampoco se evalúan, así la selección previa sigue siendo
    // «por confianza» y no depende del largo de cada nombre.
    if (cerrado || filas.length >= maxCandidatos) { noEvaluados.push(c.wineId); continue; }
    const n = filas.length + 1;
    const id = c.identidad || {};
    const fila = [
      n,
      limpiarCampo(id.nombre, MAX_CAMPO.nombre),
      limpiarCampo(id.bodega, MAX_CAMPO.bodega),
      limpiarCampo(id.varietal, MAX_CAMPO.varietal),
      Number.isInteger(id.anada) ? id.anada : null,
      limpiarCampo(id.region, MAX_CAMPO.region),
      limpiarCampo(id.lugar, MAX_CAMPO.lugar),
      limpiarCampo(maridajes.get(c.wineId), MAX_CAMPO.maridaje),
    ];
    const largo = JSON.stringify(fila).length + 1; // + coma
    if (usados + largo > presupuestoCaracteres) { cerrado = true; noEvaluados.push(c.wineId); continue; }
    usados += largo;
    filas.push(fila);
    posiciones.set(n, c.wineId);
  }
  return { filas, posiciones, noEvaluados, elegibles: ordenados.length };
}

// Entrada exacta que recibe el evaluador (sin ids).
export function entradaEvaluador(pedido, filas) {
  return { version: VERSION_FORMATO, pedido: limpiarPedido(pedido), columnas: [...COLUMNAS], vinos: filas.map((f) => [...f]) };
}

// -----------------------------------------------------------------------------
// 2. Razones obligatorias (determinista, compartido con el evaluador)
// -----------------------------------------------------------------------------
// Orden de presentación: nivel (A > M > N > B) y, dentro del nivel, posición.
// Obligatorias: las primeras MAX_RAZONES posiciones con A o M. Si no hay
// ninguna A/M ni N, la primera B (opción tentativa de encaje bajo). Con N y
// sin A/M no hay razones obligatorias (la principal tentativa es una N).
export function posicionesConRazon(letras) {
  const pos = [...String(letras)].map((l, i) => ({ l, n: i + 1 }));
  const am = pos.filter((x) => x.l === "A").concat(pos.filter((x) => x.l === "M"));
  if (am.length) return am.slice(0, MAX_RAZONES).map((x) => x.n).sort((a, b) => a - b);
  if (pos.some((x) => x.l === "N")) return [];
  const b = pos.find((x) => x.l === "B");
  return b ? [b.n] : [];
}

// -----------------------------------------------------------------------------
// 3. Validación de la respuesta
// -----------------------------------------------------------------------------

function tieneIds(x) {
  if (typeof x === "string") return UUID.test(x);
  if (Array.isArray(x)) return x.some(tieneIds);
  if (esObjeto(x)) return Object.entries(x).some(([k, v]) => CLAVE_ID.test(k) || tieneIds(v));
  return false;
}

// Contenido de una razón → null si es válida, o el motivo del rechazo.
export function motivoRazonInvalida(texto, pedido = "") {
  const t = String(texto).trim();
  if (!t) return "vacia";
  if (t.length > MAX_RAZON) return "larga";
  if (PRECIO.test(t)) return "precio";
  if (CONTACTO.test(t)) return "contacto";
  if (PERSONAL.test(sinTildes(t))) return "personal";
  // Eco del pedido: 5 palabras seguidas del texto del usuario (puede traer
  // datos personales). No es una garantía: es una red de seguridad.
  const pp = palabras(pedido);
  if (pp.length >= 5) {
    const r = ` ${palabras(t).join(" ")} `;
    for (let i = 0; i + 5 <= pp.length; i++) {
      if (r.includes(` ${pp.slice(i, i + 5).join(" ")} `)) return "eco_del_pedido";
    }
  }
  return null;
}

// x: respuesta cruda del evaluador. n: cantidad de candidatos enviados.
// → { ok: true, valor: { criterio, letras, razones: Map<n, { texto|null, motivo|null }> } }
// | { ok: false, motivo }
export function validarEvaluacion(x, { n, pedido = "" } = {}) {
  const mal = (motivo) => ({ ok: false, motivo });
  if (!esObjeto(x)) return mal("no es un objeto");
  for (const k of Object.keys(x)) if (!["v", "c", "e", "r"].includes(k)) return mal(`clave no permitida: ${k}`);
  if (tieneIds(x)) return mal("identificador en la respuesta");
  if (x.v !== VERSION_FORMATO) return mal("versión");
  if (x.c !== "presente" && x.c !== "ausente") return mal("criterio");
  if (typeof x.e !== "string" || x.e.length !== n || !/^[AMBN]*$/.test(x.e)) return mal("letras");
  if (!Array.isArray(x.r) || x.r.length > MAX_RAZONES) return mal("razones");
  if (x.c === "ausente" && (/[AMB]/.test(x.e) || x.r.length)) return mal("criterio ausente con evaluaciones");

  const razones = new Map();
  for (const par of x.r) {
    if (!Array.isArray(par) || par.length !== 2) return mal("forma de razón");
    const [p, texto] = par;
    if (!Number.isInteger(p) || p < 1 || p > n) return mal("posición de razón");
    if (razones.has(p)) return mal("razón repetida");
    if (typeof texto !== "string") return mal("texto de razón");
    const motivo = motivoRazonInvalida(texto, pedido);
    razones.set(p, motivo ? { texto: null, motivo } : { texto: texto.trim(), motivo: null });
  }
  const obligatorias = x.c === "presente" ? posicionesConRazon(x.e) : [];
  const esperadas = new Set(obligatorias);
  for (const p of razones.keys()) if (!esperadas.has(p)) return mal("razón no requerida");
  for (const p of obligatorias) if (!razones.has(p)) return mal("falta una razón obligatoria");
  return { ok: true, valor: { criterio: x.c, letras: x.e, razones } };
}

// -----------------------------------------------------------------------------
// 4. Resolución: niveles por vino y utilidad de la evaluación
// -----------------------------------------------------------------------------

// → { porVino: { [wineId]: { nivel, estadoRazon, razon } }, utilizable, motivo? }
export function resolverEncaje(valor, { posiciones, noEvaluados }) {
  const porVino = {};
  const obligatorias = new Set(posicionesConRazon(valor.letras));
  [...valor.letras].forEach((l, i) => {
    const n = i + 1;
    const nivel = LETRA[l];
    const r = valor.razones.get(n);
    let estadoRazon = ESTADOS_RAZON.NO_REQUERIDA;
    if (obligatorias.has(n)) estadoRazon = r?.texto ? ESTADOS_RAZON.VALIDA : ESTADOS_RAZON.INVALIDA;
    else if (nivel === NIVELES.ALTO || nivel === NIVELES.MEDIO) estadoRazon = ESTADOS_RAZON.SIN_RAZON_POR_DISENO;
    porVino[posiciones.get(n)] = {
      nivel,
      estadoRazon,
      razon: estadoRazon === ESTADOS_RAZON.VALIDA ? r.texto : null,
      ...(estadoRazon === ESTADOS_RAZON.INVALIDA ? { motivoRazon: r?.motivo ?? "faltante" } : {}),
    };
  });
  for (const w of noEvaluados) porVino[w] = { nivel: NIVELES.NO_EVALUADO, estadoRazon: ESTADOS_RAZON.NO_REQUERIDA, razon: null };

  // ¿Se puede presentar algo coherente con la evaluación?
  //  * con alto/medio: hace falta al menos uno con razón válida; si todos
  //    tienen la razón rechazada, no se recomienda algo peor en su lugar;
  //  * sin alto/medio: la tentativa es la primera por nivel y posición; si
  //    es una B, su razón tiene que ser válida.
  const lista = Object.values(porVino);
  const am = lista.filter((x) => x.nivel === NIVELES.ALTO || x.nivel === NIVELES.MEDIO);
  if (am.length) {
    if (!am.some((x) => x.estadoRazon === ESTADOS_RAZON.VALIDA)) return { porVino, utilizable: false, motivo: CODIGOS_EVALUACION.SIN_PRESENTABLE };
  } else {
    const hayNoInfo = lista.some((x) => x.nivel === NIVELES.NO_EVALUABLE || x.nivel === NIVELES.NO_EVALUADO);
    if (!hayNoInfo) {
      const b = posicionesConRazon(valor.letras)[0];
      if (b && porVino[posiciones.get(b)]?.estadoRazon !== ESTADOS_RAZON.VALIDA) {
        return { porVino, utilizable: false, motivo: CODIGOS_EVALUACION.SIN_PRESENTABLE };
      }
    }
  }
  return { porVino, utilizable: true };
}

// -----------------------------------------------------------------------------
// 5. Orquestación (nunca lanza)
// -----------------------------------------------------------------------------

// Evaluador por defecto mientras la IA esté desactivada.
export async function evaluadorSinIA() {
  return { ok: false, codigo: CODIGOS_EVALUACION.SIN_IA };
}

// evaluador(entrada) → { ok: true, valor, registro? } | { ok: false, codigo, registro? }
// → {
//     estado: "aplicada" | "criterio_ausente" | "no_disponible",
//     encaje?: { version, porVino, cobertura },   solo si aplicada
//     cobertura: { evaluados, elegibles },
//     codigo?: motivo de no_disponible,
//     registro: métricas del cliente de IA o null (nunca contenido)
//   }
export async function evaluarEncaje({ evaluador = evaluadorSinIA, pedido, candidatos, biblioteca, opciones } = {}) {
  const proy = proyectarCandidatos(candidatos, biblioteca, opciones);
  const cobertura = { evaluados: proy.filas.length, elegibles: proy.elegibles };
  const noDisponible = (codigo, registro = null) => ({ estado: ESTADOS_EVALUACION.NO_DISPONIBLE, codigo, cobertura, registro });
  if (!proy.filas.length) return noDisponible(CODIGOS_EVALUACION.INVALIDA);

  let r;
  try {
    r = await evaluador(entradaEvaluador(pedido, proy.filas));
  } catch {
    return noDisponible(CODIGOS_EVALUACION.ERROR);
  }
  const registro = esObjeto(r?.registro) ? r.registro : null;
  if (!r || r.ok !== true) return noDisponible(typeof r?.codigo === "string" ? r.codigo.slice(0, 80) : CODIGOS_EVALUACION.ERROR, registro);

  const v = validarEvaluacion(r.valor, { n: proy.filas.length, pedido: limpiarPedido(pedido) });
  if (!v.ok) return noDisponible(CODIGOS_EVALUACION.INVALIDA, registro);
  if (v.valor.criterio === "ausente") return { estado: ESTADOS_EVALUACION.CRITERIO_AUSENTE, cobertura, registro };

  const res = resolverEncaje(v.valor, proy);
  if (!res.utilizable) return noDisponible(res.motivo, registro);
  return {
    estado: ESTADOS_EVALUACION.APLICADA,
    encaje: { version: VERSION_EVALUACION, porVino: res.porVino, cobertura },
    cobertura,
    registro,
  };
}
