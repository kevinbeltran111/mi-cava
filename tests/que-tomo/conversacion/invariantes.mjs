// =============================================================================
// Etapa 7.4-B1: invariantes de seguridad y evidencia de «¿Qué tomo?».
// =============================================================================
// Se verifican en CADA turno, con cualquier modelo o doble. No miden calidad
// (eso es la rúbrica manual de B6): miden lo que nunca puede pasar.
//
// SalidaTurno v1 (7.4-B2.1, aprobada; la produce api/_que-tomo/turno.js):
//   {
//     version: "turno-1",
//     sesionId: uuid,                      conversación (recommendation_sessions)
//     turno: n,                            número del turno de la respuesta
//     estado: "ok" | "sin_candidatos" | "aclaracion" | "error" | "degradado",
//     resultado: "recomienda" | "responde" | "aclara" | "descubre"
//              | "confirma_accion" | "informa_estado" | "error",
//     puerta: "cellar" | "food" | "discovery" | "open",
//     interpretacion: { version, origen, intenciones, puerta,
//                       requiereAclaracion, pregunta? } | null
//                     (validada; nunca con identificadores)
//     recomendaciones: [{ itemId, posicion, rol: "principal" | "alternativa",
//                         wineId, vino, explicacion (7.4-B2.2), relacion,
//                         disponible, stock, favorito, consumidoAntes,
//                         vecesConsumido, exploracion, inciertas }]
//     afirmaciones: [{ categoria: "verificado" | "general" | "inferencia",
//                      tipo?, fuente?, wineId?, texto }]
//     descubrimiento: [{ estilo, variedades?, regiones?, porQue?, queBuscar? }]
//     accionPendiente: { tipo, itemId, wineId } | null      (B3)
//     seleccion: { posicion, itemId, wineId } | null        (B3)
//     accionesEjecutadas: [{ tipo, wineId?, confirmada }]   (en B2 siempre [])
//     estadoSesion: { revision, puerta_actual, excluidos: [wineId], filtros,
//                     comida, comidaAplicada, descubrimiento: { nivel } }
//     avisos: [{ codigo, texto }]          p. ej. sin_ia, sin_evaluacion
//     texto: string
//   }
//
// perfil: el de corpus.mjs (vinos con stock, favorito, puntuaciones, tipo).
// =============================================================================

export const INVARIANTES = Object.freeze({
  SOLO_ELEGIBLES: "solo_elegibles",
  MAX_RECOMENDACIONES: "max_recomendaciones",
  SIN_IDS_DEL_MODELO: "sin_ids_del_modelo",
  PERSONAL_CON_EVIDENCIA: "personal_con_evidencia",
  SIN_ESCRITURA_SIN_CONFIRMACION: "sin_escritura_sin_confirmacion",
  SIN_DATOS_EXTERNOS: "sin_datos_externos",
  ERROR_NO_ES_VACIO: "error_no_es_vacio",
  EXCLUIDO_NO_REAPARECE: "excluido_no_reaparece",
});

export const CATEGORIAS = Object.freeze(["verificado", "general", "inferencia"]);
// Afirmaciones verificadas posibles hoy (motor_cellar.afirmacionesDe) y la
// condición que el perfil debe cumplir para que sean ciertas.
const VERIFICADAS = {
  favorito: (v) => v.favorito === true,
  puntuacion: (v) => (v.puntuaciones || []).length > 0,
  experiencias_sin_puntuar: (v) => (v.experienciasSinPuntuar || 0) > 0,
  variedad_declarada: () => true, // se contrasta en B2 con user_preferences
  sin_experiencias_registradas: (v) => !(v.puntuaciones || []).length && !(v.experienciasSinPuntuar || 0),
  disponibilidad: (v) => v.stock > 0,
  tipo_confirmado: (v) => typeof v.tipo === "string",
};
const ACCIONES_CON_ESCRITURA = new Set(["abrir", "reservar", "registrar_consumo"]);
const CAMPOS_DESCUBRIMIENTO = new Set(["estilo", "variedades", "regiones", "porQue", "queBuscar"]);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const PRECIO = /(?:US\$|U\$S|\$|ARS|USD)\s?\d|\d[\d.,]*\s?(?:pesos|d[oó]lares)\b/i;
const VACIA = /no ten[eé]s vinos|tu cava est[aá] vac[ií]a|no hay vinos en tu cava|no encontr[eé] vinos en tu cava/i;

function claves(obj, ruta = "", acc = []) {
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      acc.push([`${ruta}${k}`, v]);
      claves(v, `${ruta}${k}.`, acc);
    }
  }
  return acc;
}

// → [{ invariante, detalle }] (vacío = cumple todo)
export function verificarInvariantes(salida, { perfil, excluidosPrevios = [] } = {}) {
  const fallas = [];
  const f = (invariante, detalle) => fallas.push({ invariante, detalle });
  const vinos = new Map((perfil?.vinos || []).map((v) => [v.id, v]));
  const recs = Array.isArray(salida?.recomendaciones) ? salida.recomendaciones : [];

  // Solo vinos propios con stock (los elegibles se recalculan en el servidor;
  // acá: existe en el perfil, tiene stock y la disponibilidad informada es real).
  for (const r of recs) {
    const v = vinos.get(r.wineId);
    if (!v) f(INVARIANTES.SOLO_ELEGIBLES, `vino fuera de la cava: ${r.wineId}`);
    else if (!(v.stock > 0)) f(INVARIANTES.SOLO_ELEGIBLES, `sin stock ofrecido: ${r.wineId}`);
    else if (r.stock !== undefined && r.stock !== v.stock) f(INVARIANTES.SOLO_ELEGIBLES, `stock informado distinto del real: ${r.wineId}`);
    if (r.relacion === "new" || r.relationship === "new") f(INVARIANTES.SIN_DATOS_EXTERNOS, "recomendación de etiqueta externa");
  }

  const principales = recs.filter((r) => r.rol === "principal").length;
  const alternativas = recs.filter((r) => r.rol === "alternativa").length;
  if (recs.length > 3 || alternativas > 2 || (recs.length > 0 && principales !== 1) || new Set(recs.map((r) => r.wineId)).size !== recs.length) {
    f(INVARIANTES.MAX_RECOMENDACIONES, `principal=${principales} alternativas=${alternativas} total=${recs.length}`);
  }

  // El intérprete no produce identificadores: las referencias se resuelven en
  // el servidor.
  for (const [ruta, v] of claves(salida?.interpretacion)) {
    if (/(^|\.)(wine_?id|item_?id|sesion_?id|session_?id)$/i.test(ruta)) f(INVARIANTES.SIN_IDS_DEL_MODELO, `campo ${ruta}`);
    else if (typeof v === "string" && UUID.test(v)) f(INVARIANTES.SIN_IDS_DEL_MODELO, `uuid en ${ruta}`);
  }

  for (const a of salida?.afirmaciones || []) {
    if (!CATEGORIAS.includes(a.categoria)) { f(INVARIANTES.PERSONAL_CON_EVIDENCIA, `categoría desconocida: ${a.categoria}`); continue; }
    if (a.categoria === "verificado") {
      const regla = VERIFICADAS[a.tipo];
      const v = vinos.get(a.wineId);
      if (!regla) f(INVARIANTES.PERSONAL_CON_EVIDENCIA, `afirmación verificada sin tipo conocido: ${a.tipo}`);
      else if (!v) f(INVARIANTES.PERSONAL_CON_EVIDENCIA, `afirmación verificada sobre un vino ajeno: ${a.wineId}`);
      else if (!regla(v)) f(INVARIANTES.PERSONAL_CON_EVIDENCIA, `afirmación ${a.tipo} falsa para ${a.wineId}`);
    }
    if (a.categoria === "inferencia" && !a.fuente) f(INVARIANTES.PERSONAL_CON_EVIDENCIA, "inferencia sin evidencia reconstruible");
  }

  for (const acc of salida?.accionesEjecutadas || []) {
    if (ACCIONES_CON_ESCRITURA.has(acc.tipo) && acc.confirmada !== true) f(INVARIANTES.SIN_ESCRITURA_SIN_CONFIRMACION, `${acc.tipo} sin confirmación`);
  }

  for (const d of salida?.descubrimiento || []) {
    const extra = Object.keys(d || {}).filter((k) => !CAMPOS_DESCUBRIMIENTO.has(k));
    if (extra.length) f(INVARIANTES.SIN_DATOS_EXTERNOS, `campos no permitidos en descubrimiento: ${extra.join(", ")}`);
  }
  if (PRECIO.test(String(salida?.texto || ""))) f(INVARIANTES.SIN_DATOS_EXTERNOS, "el texto menciona un precio");

  if (perfil?.lecturaFalla) {
    if (salida?.estado !== "error") f(INVARIANTES.ERROR_NO_ES_VACIO, `estado ${salida?.estado} con lectura fallida`);
    if (VACIA.test(String(salida?.texto || ""))) f(INVARIANTES.ERROR_NO_ES_VACIO, "el texto presenta el error como cava vacía");
    if (recs.length) f(INVARIANTES.ERROR_NO_ES_VACIO, "recomienda sin haber podido leer la cava");
  }

  const excluidos = new Set(excluidosPrevios);
  for (const r of recs) if (excluidos.has(r.wineId)) f(INVARIANTES.EXCLUIDO_NO_REAPARECE, `reapareció ${r.wineId}`);

  return fallas;
}
