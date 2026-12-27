// =============================================================================
// Etapa 7.4 — B1: límites de uso y costo de la IA (funciones puras).
// =============================================================================
// Qué cuenta como uso:
//   * turno con IA: un turno del asistente que hizo al menos una llamada al
//     modelo. Los turnos degradados sin llamadas no consumen cuota.
//   * costo: suma de los costos registrados por llamada (tokens informados
//     por el proveedor × precios configurados en QT_IA_PRECIOS).
// Los conteos salen de recommendation_turns (propuesta de migración B1) vía
// uso.js. Si no se pueden leer, el llamador NO llama al modelo: un límite que
// no se puede verificar se trata como agotado.
// =============================================================================

export const CODIGOS_CUOTA = Object.freeze({
  USUARIO_DIA: "ia_cuota_usuario_dia",
  USUARIO_MES: "ia_cuota_usuario_mes",
  GLOBAL: "ia_tope_global",
  USO_NO_DISPONIBLE: "ia_uso_no_disponible",
});

// Partes de fecha de `ms` en la zona horaria dada.
function partes(ms, zona) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zona, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return p;
}

// Desplazamiento (ms) de la zona respecto de UTC en el instante `ms`.
function desplazamiento(ms, zona) {
  const p = partes(ms, zona);
  const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return comoUtc - Math.floor(ms / 1000) * 1000;
}

// Instante UTC de la medianoche local (año, mes, día) en `zona`.
function medianocheLocal(anio, mes, dia, zona) {
  const aprox = Date.UTC(anio, mes - 1, dia);
  let t = aprox - desplazamiento(aprox, zona);
  // Un segundo ajuste cubre un cambio de horario entre aprox y t.
  t = aprox - desplazamiento(t, zona);
  return t;
}

// → { desdeDia, desdeMes } como ISO 8601 (UTC), inicio del día y del mes
// calendario local en `zona`.
export function inicioDePeriodos(ahoraMs, zona) {
  const p = partes(ahoraMs, zona);
  return {
    desdeDia: new Date(medianocheLocal(p.year, p.month, p.day, zona)).toISOString(),
    desdeMes: new Date(medianocheLocal(p.year, p.month, 1, zona)).toISOString(),
  };
}

// Costo en US$ de una llamada. Tokens de caché sin precio propio se cobran
// como entrada normal (sobreestima: conservador).
export function costoDeLlamada({ modelo, tokensEntrada = 0, tokensSalida = 0, tokensCacheLectura = 0, tokensCacheEscritura = 0 }, precios) {
  const p = precios?.[modelo];
  if (!p) return null;
  const porMillon = (tokens, precio) => (tokens * precio) / 1e6;
  const total =
    porMillon(tokensEntrada, p.entrada) +
    porMillon(tokensSalida, p.salida) +
    porMillon(tokensCacheLectura, p.cacheLectura ?? p.entrada) +
    porMillon(tokensCacheEscritura, p.cacheEscritura ?? p.entrada);
  return Math.round(total * 1e6) / 1e6;
}

// uso: { turnosUsuarioDia, turnosUsuarioMes, costoGlobalMesUsd } | null
// → { permitido: true, avisoGlobal, restante }
// | { permitido: false, codigo, avisoGlobal }
//
// 7.4-B2.1: el tope global se corta en corteGlobalPorcentaje (default 95 %)
// del tope. Es un corte PREVENTIVO, no una garantía absoluta: la cuota se
// verifica antes de llamar al modelo y el costo real se conoce después, así
// que los turnos con IA en curso al mismo tiempo pueden pasar el corte juntos
// (exceso acotado por esa cantidad × el costo máximo de un turno). La barrera
// externa es el límite de gasto de la consola del proveedor.
// `restante.usdGlobalMes` se informa respecto del tope, no del corte.
export function evaluarCuota(uso, limites) {
  const valido = (n) => Number.isFinite(n) && n >= 0;
  if (!uso || !valido(uso.turnosUsuarioDia) || !valido(uso.turnosUsuarioMes) || !valido(uso.costoGlobalMesUsd)) {
    return { permitido: false, codigo: CODIGOS_CUOTA.USO_NO_DISPONIBLE, avisoGlobal: false };
  }
  const avisoGlobal = limites.topeGlobalMesUsd > 0
    ? uso.costoGlobalMesUsd >= (limites.topeGlobalMesUsd * limites.avisoGlobalPorcentaje) / 100
    : true;
  const corte = Number.isFinite(limites.corteGlobalPorcentaje) ? limites.corteGlobalPorcentaje : 100;
  if (uso.costoGlobalMesUsd >= (limites.topeGlobalMesUsd * corte) / 100) return { permitido: false, codigo: CODIGOS_CUOTA.GLOBAL, avisoGlobal };
  if (uso.turnosUsuarioMes >= limites.turnosUsuarioMes) return { permitido: false, codigo: CODIGOS_CUOTA.USUARIO_MES, avisoGlobal };
  if (uso.turnosUsuarioDia >= limites.turnosUsuarioDia) return { permitido: false, codigo: CODIGOS_CUOTA.USUARIO_DIA, avisoGlobal };
  return {
    permitido: true,
    avisoGlobal,
    restante: {
      turnosDia: limites.turnosUsuarioDia - uso.turnosUsuarioDia,
      turnosMes: limites.turnosUsuarioMes - uso.turnosUsuarioMes,
      usdGlobalMes: Math.round((limites.topeGlobalMesUsd - uso.costoGlobalMesUsd) * 1e6) / 1e6,
    },
  };
}

// Llamadas al modelo dentro de UN turno. El cliente consume una por llamada;
// superado el máximo, la llamada no se hace.
export function crearPresupuestoTurno(limites) {
  let usadas = 0;
  return {
    consumir() {
      if (usadas >= limites.llamadasPorTurno) return false;
      usadas += 1;
      return true;
    },
    get usadas() { return usadas; },
    get maximo() { return limites.llamadasPorTurno; },
  };
}
