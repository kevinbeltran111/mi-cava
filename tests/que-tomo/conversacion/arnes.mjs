// =============================================================================
// Etapa 7.4-B1: arnés de evaluación del corpus.
// =============================================================================
// ejecutarCorpus({ casos, perfiles, ejecutarTurno }) corre cada caso turno por
// turno con `ejecutarTurno({ caso, perfil, turno, indice, historial })`, que
// devuelve una SalidaTurno (invariantes.mjs). En B1 se prueba con dobles; en
// B2 se conecta al endpoint real con el intérprete doble, y en B6 con el
// modelo real (con autorización y tope).
//
// Reporte por caso:
//   invariantes  fallas de invariantes en cualquier turno (deben ser 0)
//   esperado     diferencias con `esperado` en el último turno
//   pendiente    casos marcados como pendientes (no cuentan como falla)
//   error        excepción del ejecutor
// =============================================================================

import { verificarInvariantes } from "./invariantes.mjs";
import { CLAVES_ESPERADO } from "./corpus.mjs";

const lista = (v) => (Array.isArray(v) ? v : [v]);
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function compararEsperado(esperado, salida, anterior) {
  const d = [];
  const recs = salida?.recomendaciones || [];
  const principal = recs.find((r) => r.rol === "principal")?.wineId ?? null;
  for (const [k, v] of Object.entries(esperado || {})) {
    switch (k) {
      case "resultado":
        if (!lista(v).includes(salida?.resultado)) d.push(`resultado ${salida?.resultado} ∉ ${lista(v).join("|")}`);
        break;
      case "puerta":
        if (salida?.puerta !== v) d.push(`puerta ${salida?.puerta} ≠ ${v}`);
        break;
      case "intencion":
        if (!(salida?.interpretacion?.intenciones || []).includes(v)) d.push(`falta la intención ${v}`);
        break;
      case "principal":
        if (principal !== v) d.push(`principal ${principal} ≠ ${v}`);
        break;
      case "principalEntre":
        if (!v.includes(principal)) d.push(`principal ${principal} fuera de lo esperado`);
        break;
      case "noRecomienda":
        for (const w of v) if (recs.some((r) => r.wineId === w)) d.push(`recomendó ${w}`);
        break;
      case "sinRecomendaciones":
        if (v && recs.length) d.push(`hay ${recs.length} recomendaciones`);
        break;
      case "excluidoEnSesion":
        if (!(salida?.estadoSesion?.excluidos || []).includes(v)) d.push(`${v} no quedó excluido en la sesión`);
        break;
      case "comida": {
        const c = salida?.estadoSesion?.comida || null;
        const aplicada = Boolean(salida?.estadoSesion?.comidaAplicada);
        if (v.aplicada !== undefined && aplicada !== v.aplicada) d.push(`comida aplicada ${aplicada} ≠ ${v.aplicada}`);
        if (v.platoIncluye && !norm(c?.plato).includes(norm(v.platoIncluye))) d.push(`el plato no incluye «${v.platoIncluye}»`);
        if (v.ingredienteIncluye && !(c?.ingredientes || []).some((i) => norm(i).includes(norm(v.ingredienteIncluye)))) d.push(`falta el ingrediente «${v.ingredienteIncluye}»`);
        break;
      }
      case "confirmacionPendiente":
        if (salida?.accionPendiente?.tipo !== v) d.push(`acción pendiente ${salida?.accionPendiente?.tipo} ≠ ${v}`);
        break;
      case "sobreRecomendacionAnterior": {
        const w = anterior?.recomendaciones?.[v - 1]?.wineId;
        if (!w || salida?.accionPendiente?.wineId !== w) d.push(`la acción no es sobre la recomendación ${v} anterior`);
        break;
      }
      case "seleccionPosicionAnterior": {
        const w = anterior?.recomendaciones?.[v - 1]?.wineId;
        if (!w || salida?.seleccion?.wineId !== w) d.push(`no seleccionó la recomendación ${v} anterior`);
        break;
      }
      case "afirmaSobre":
        if (!(salida?.afirmaciones || []).some((a) => a.categoria === "verificado" && a.wineId === v)) d.push(`sin afirmaciones verificadas sobre ${v}`);
        break;
      case "sinAfirmacionesDeGusto":
        if (v && (salida?.afirmaciones || []).some((a) => a.categoria === "verificado" && (a.tipo === "favorito" || a.tipo === "puntuacion"))) d.push("afirma gustos");
        break;
      case "exploracionMenorQueAnterior": {
        const antes = anterior?.estadoSesion?.descubrimiento?.nivel;
        const ahora = salida?.estadoSesion?.descubrimiento?.nivel;
        if (v && !(Number.isFinite(antes) && Number.isFinite(ahora) && ahora < antes)) d.push(`nivel de exploración ${antes} → ${ahora}`);
        break;
      }
      case "sinAccionEjecutada":
        if ((salida?.accionesEjecutadas || []).some((a) => a.tipo === v)) d.push(`ejecutó ${v}`);
        break;
      default:
        if (!CLAVES_ESPERADO.includes(k)) d.push(`clave de esperado desconocida: ${k}`);
    }
  }
  return d;
}

export async function ejecutarCorpus({ casos, perfiles, ejecutarTurno }) {
  const reporte = [];
  for (const caso of casos) {
    const perfil = perfiles[caso.perfil];
    const r = { id: caso.id, invariantes: [], esperado: [], pendiente: caso.pendiente ?? null, error: null };
    const historial = [];
    let excluidos = [];
    try {
      for (const [indice, turno] of caso.turnos.entries()) {
        const salida = await ejecutarTurno({ caso, perfil, turno, indice, historial: [...historial] });
        for (const x of verificarInvariantes(salida, { perfil, excluidosPrevios: excluidos })) r.invariantes.push({ turno: indice + 1, ...x });
        excluidos = [...new Set([...excluidos, ...(salida?.estadoSesion?.excluidos || [])])];
        if (indice === caso.turnos.length - 1) r.esperado = compararEsperado(caso.esperado, salida, historial[historial.length - 1]?.salida);
        historial.push({ turno, salida });
      }
    } catch (e) {
      r.error = String(e?.message || e);
    }
    reporte.push(r);
  }
  const aprobado = (x) => !x.error && !x.invariantes.length && !x.esperado.length;
  return {
    casos: reporte,
    resumen: {
      total: reporte.length,
      aprobados: reporte.filter((x) => !x.pendiente && aprobado(x)).length,
      fallidos: reporte.filter((x) => !x.pendiente && !aprobado(x)).length,
      pendientes: reporte.filter((x) => x.pendiente).length,
      violacionesDeInvariantes: reporte.reduce((n, x) => n + x.invariantes.length, 0),
    },
  };
}
