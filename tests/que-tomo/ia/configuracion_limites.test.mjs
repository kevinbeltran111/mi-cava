// Etapa 7.4-B1: configuración y límites de la IA (sin red).
import { test } from "node:test";
import assert from "node:assert/strict";
import { leerConfiguracionIA, configuracionPublica, LIMITES_POR_DEFECTO, MOTIVOS_DESHABILITADA } from "../../../api/_ia/configuracion.js";
import { inicioDePeriodos, costoDeLlamada, evaluarCuota, crearPresupuestoTurno, CODIGOS_CUOTA } from "../../../api/_ia/limites.js";
import { ENTORNO_HABILITADO } from "./doble_proveedor.mjs";

// --- configuración -----------------------------------------------------------

test("sin variables: IA apagada, con límites por defecto", () => {
  const c = leerConfiguracionIA({});
  assert.equal(c.habilitada, false);
  assert.equal(c.motivo, MOTIVOS_DESHABILITADA.APAGADA);
  assert.deepEqual(c.limites, LIMITES_POR_DEFECTO);
});

test("la clave sola no habilita: hace falta QT_IA_HABILITADA=true", () => {
  const c = leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_HABILITADA: "" });
  assert.equal(c.motivo, MOTIVOS_DESHABILITADA.APAGADA);
});

test("habilitada sin clave, sin modelo o sin precios queda deshabilitada (no hay modelos ni precios por defecto)", () => {
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, ANTHROPIC_API_KEY: " " }).motivo, MOTIVOS_DESHABILITADA.SIN_CLAVE);
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_MODELO_REDACTOR: "" }).motivo, MOTIVOS_DESHABILITADA.SIN_MODELO);
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_PRECIOS: "" }).motivo, MOTIVOS_DESHABILITADA.SIN_PRECIOS);
});

test("precios faltantes para un modelo configurado o mal formados → configuración inválida", () => {
  const sinRedactor = JSON.stringify({ "modelo-interprete-prueba": { entrada: 1, salida: 5 } });
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_PRECIOS: sinRedactor }).motivo, MOTIVOS_DESHABILITADA.INVALIDA);
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_PRECIOS: "{no json" }).motivo, MOTIVOS_DESHABILITADA.INVALIDA);
  const negativo = JSON.stringify({ "modelo-interprete-prueba": { entrada: -1, salida: 5 }, "modelo-redactor-prueba": { entrada: 1, salida: 5 } });
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_PRECIOS: negativo }).motivo, MOTIVOS_DESHABILITADA.INVALIDA);
});

test("límites fuera de rango → configuración inválida (no se toma un valor a medias)", () => {
  for (const [k, v] of [["QT_IA_TIEMPO_LIMITE_MS", "500"], ["QT_IA_LLAMADAS_POR_TURNO", "9"], ["QT_IA_TURNOS_USUARIO_DIA", "1.5"], ["QT_IA_ZONA_HORARIA", "Marte/Olympus"]]) {
    const c = leerConfiguracionIA({ ...ENTORNO_HABILITADO, [k]: v });
    assert.equal(c.habilitada, false, k);
    assert.equal(c.motivo, MOTIVOS_DESHABILITADA.INVALIDA, k);
    assert.ok(c.errores.length >= 1);
  }
});

test("configuración completa: habilitada, límites ajustables, la vista pública no trae la clave", () => {
  const c = leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_TURNOS_USUARIO_DIA: "10", QT_IA_TOPE_GLOBAL_MES_USD: "12.5" });
  assert.equal(c.habilitada, true);
  assert.equal(c.limites.turnosUsuarioDia, 10);
  assert.equal(c.limites.topeGlobalMesUsd, 12.5);
  assert.equal(c.modelos.interprete, "modelo-interprete-prueba");
  const pub = configuracionPublica(c);
  assert.equal("clave" in pub, false);
  assert.ok(!JSON.stringify(pub).includes(ENTORNO_HABILITADO.ANTHROPIC_API_KEY));
});

// --- períodos ----------------------------------------------------------------

test("inicio de día y mes en la zona de Buenos Aires (UTC-3)", () => {
  // 2026-11-01 02:30 UTC = 31/10 23:30 en Buenos Aires: el día y el mes
  // locales siguen siendo octubre.
  const p = inicioDePeriodos(Date.UTC(2026, 10, 1, 2, 30), "America/Argentina/Buenos_Aires");
  assert.equal(p.desdeDia, "2026-10-31T03:00:00.000Z");
  assert.equal(p.desdeMes, "2026-10-01T03:00:00.000Z");
  const q = inicioDePeriodos(Date.UTC(2026, 10, 27, 23, 0), "America/Argentina/Buenos_Aires");
  assert.equal(q.desdeDia, "2026-11-27T03:00:00.000Z");
  assert.equal(q.desdeMes, "2026-11-01T03:00:00.000Z");
});

test("inicio de día con cambio de horario (zona con DST)", () => {
  // Madrid: 2026-03-29 pasa de UTC+1 a UTC+2 a las 02:00 locales.
  const p = inicioDePeriodos(Date.UTC(2026, 2, 29, 12, 0), "Europe/Madrid");
  assert.equal(p.desdeDia, "2026-03-28T23:00:00.000Z");
  assert.equal(p.desdeMes, "2026-02-28T23:00:00.000Z");
});

// --- costo -------------------------------------------------------------------

test("costo por llamada con precios configurados; caché sin precio propio se cobra como entrada", () => {
  const precios = { m: { entrada: 3, salida: 15, cacheLectura: 0.3, cacheEscritura: null } };
  assert.equal(costoDeLlamada({ modelo: "m", tokensEntrada: 7500, tokensSalida: 1000 }, precios), 0.0375);
  assert.equal(costoDeLlamada({ modelo: "m", tokensCacheLectura: 1_000_000 }, precios), 0.3);
  assert.equal(costoDeLlamada({ modelo: "m", tokensCacheEscritura: 1_000_000 }, precios), 3);
  assert.equal(costoDeLlamada({ modelo: "otro", tokensEntrada: 10 }, precios), null);
});

// --- cuota -------------------------------------------------------------------

const L = { ...LIMITES_POR_DEFECTO };

test("cuota: permitido con restante; aviso global desde el 80 %", () => {
  const r = evaluarCuota({ turnosUsuarioDia: 3, turnosUsuarioMes: 30, costoGlobalMesUsd: 10 }, L);
  assert.equal(r.permitido, true);
  assert.equal(r.avisoGlobal, false);
  assert.deepEqual(r.restante, { turnosDia: 37, turnosMes: 370, usdGlobalMes: 40 });
  assert.equal(evaluarCuota({ turnosUsuarioDia: 0, turnosUsuarioMes: 0, costoGlobalMesUsd: 40 }, L).avisoGlobal, true);
});

test("cuota: agotada por día, por mes y por tope global (el global prevalece)", () => {
  assert.equal(evaluarCuota({ turnosUsuarioDia: 40, turnosUsuarioMes: 40, costoGlobalMesUsd: 0 }, L).codigo, CODIGOS_CUOTA.USUARIO_DIA);
  assert.equal(evaluarCuota({ turnosUsuarioDia: 0, turnosUsuarioMes: 400, costoGlobalMesUsd: 0 }, L).codigo, CODIGOS_CUOTA.USUARIO_MES);
  assert.equal(evaluarCuota({ turnosUsuarioDia: 40, turnosUsuarioMes: 400, costoGlobalMesUsd: 50 }, L).codigo, CODIGOS_CUOTA.GLOBAL);
});

test("cuota: uso ilegible o ausente se trata como agotado", () => {
  for (const uso of [null, {}, { turnosUsuarioDia: -1, turnosUsuarioMes: 0, costoGlobalMesUsd: 0 }, { turnosUsuarioDia: 0, turnosUsuarioMes: 0, costoGlobalMesUsd: NaN }]) {
    const r = evaluarCuota(uso, L);
    assert.equal(r.permitido, false);
    assert.equal(r.codigo, CODIGOS_CUOTA.USO_NO_DISPONIBLE);
  }
});

test("presupuesto de llamadas por turno", () => {
  const p = crearPresupuestoTurno({ llamadasPorTurno: 2 });
  assert.equal(p.consumir(), true);
  assert.equal(p.consumir(), true);
  assert.equal(p.consumir(), false);
  assert.equal(p.usadas, 2);
});

// --- 7.4-B2.1: corte preventivo del tope global ----------------------------------

test("cuota: corte preventivo al 95 % del tope global (94,99 % permite; 95 % y 100 % bloquean)", () => {
  assert.equal(L.corteGlobalPorcentaje, 95);
  const con = (usd) => evaluarCuota({ turnosUsuarioDia: 0, turnosUsuarioMes: 0, costoGlobalMesUsd: usd }, L);
  assert.equal(con(47.495).permitido, true);
  assert.equal(con(47.5).codigo, CODIGOS_CUOTA.GLOBAL);
  assert.equal(con(50).codigo, CODIGOS_CUOTA.GLOBAL);
  assert.equal(con(47.495).restante.usdGlobalMes, 2.505, "el restante se informa respecto del tope");
});

test("cuota: límites por usuario en su borde exacto, con el corte global vigente", () => {
  assert.equal(evaluarCuota({ turnosUsuarioDia: 39, turnosUsuarioMes: 399, costoGlobalMesUsd: 0 }, L).permitido, true);
  assert.equal(evaluarCuota({ turnosUsuarioDia: 40, turnosUsuarioMes: 399, costoGlobalMesUsd: 0 }, L).codigo, CODIGOS_CUOTA.USUARIO_DIA);
  assert.equal(evaluarCuota({ turnosUsuarioDia: 0, turnosUsuarioMes: 400, costoGlobalMesUsd: 0 }, L).codigo, CODIGOS_CUOTA.USUARIO_MES);
});

test("configuración: QT_IA_CORTE_GLOBAL_PORCENTAJE entre 50 y 100; fuera de rango deshabilita la IA", () => {
  assert.equal(leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_CORTE_GLOBAL_PORCENTAJE: "90" }).limites.corteGlobalPorcentaje, 90);
  for (const malo of ["49", "101", "95.5", "x"]) {
    const c = leerConfiguracionIA({ ...ENTORNO_HABILITADO, QT_IA_CORTE_GLOBAL_PORCENTAJE: malo });
    assert.equal(c.habilitada, false, malo);
    assert.equal(c.motivo, MOTIVOS_DESHABILITADA.INVALIDA, malo);
  }
});
