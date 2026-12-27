// =============================================================================
// Etapa 7.4-B2.3: niveles de encaje y estados de razón (constantes compartidas
// por evaluacion.js y motor_cellar.js). Ver evaluacion.js.
// =============================================================================

export const NIVELES = Object.freeze({
  ALTO: "alto", MEDIO: "medio", BAJO: "bajo", NO_EVALUABLE: "no_evaluable", NO_EVALUADO: "no_evaluado",
});
// P3: alto > medio > no evaluable (y no evaluado) > bajo.
export const RANGO_NIVEL = Object.freeze({
  [NIVELES.ALTO]: 0, [NIVELES.MEDIO]: 1, [NIVELES.NO_EVALUABLE]: 2, [NIVELES.NO_EVALUADO]: 2, [NIVELES.BAJO]: 3,
});
export const ESTADOS_RAZON = Object.freeze({
  VALIDA: "valida", INVALIDA: "invalida", SIN_RAZON_POR_DISENO: "sin_razon_por_diseno", NO_REQUERIDA: "no_requerida",
});
