// Etapa 7.4-B1: cliente de IA contra un doble del proveedor (sin red).
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearClienteIA, CODIGOS_IA, URL_MENSAJES, extraerJson } from "../../../api/_ia/cliente.js";
import { MOTIVOS_DESHABILITADA } from "../../../api/_ia/configuracion.js";
import { CODIGOS_CUOTA } from "../../../api/_ia/limites.js";
import { leerUsoIA } from "../../../api/_ia/uso.js";
import { ENTORNO_HABILITADO, crearDobleProveedor, respuestaTexto } from "./doble_proveedor.mjs";

const pedidoTexto = { tarea: "redactor", sistema: "Sos un sommelier.", mensajes: [{ rol: "user", texto: "¿Qué es un vino de guarda?" }] };
const pedidoJson = (validar) => ({ tarea: "interprete", sistema: "Devolvé JSON.", mensajes: [{ rol: "user", texto: "hoy no quiero Malbec" }], formato: "json", ...(validar ? { validar } : {}) });

function cliente(respuestas, entorno = ENTORNO_HABILITADO, reloj) {
  const doble = crearDobleProveedor(respuestas);
  let t = 1_000_000;
  const c = crearClienteIA({ entorno, fetchImpl: doble.fetchImpl, ahora: reloj || (() => (t += 150)) });
  return { c, doble };
}

test("deshabilitada: no llama al proveedor y pide degradar con el motivo", async () => {
  const { c, doble } = cliente([], {});
  assert.equal(c.habilitada, false);
  assert.equal(c.motivoDeshabilitada, MOTIVOS_DESHABILITADA.APAGADA);
  const r = await c.llamar(pedidoTexto, c.nuevoTurno());
  assert.deepEqual([r.ok, r.codigo, r.degradar], [false, MOTIVOS_DESHABILITADA.APAGADA, true]);
  assert.equal(doble.llamadas.length, 0);
  assert.equal(c.verificarCuota({ turnosUsuarioDia: 0, turnosUsuarioMes: 0, costoGlobalMesUsd: 0 }).permitido, false);
});

test("llamada de texto: cuerpo, cabeceras, modelo por tarea, tope de salida y registro de uso con costo", async () => {
  const { c, doble } = cliente([respuestaTexto("  Un vino pensado para evolucionar en botella.  ", { usage: { input_tokens: 5000, output_tokens: 700, cache_read_input_tokens: 2000 } })]);
  const r = await c.llamar(pedidoTexto, c.nuevoTurno());
  assert.equal(r.ok, true);
  assert.equal(r.texto, "Un vino pensado para evolucionar en botella.");
  const [ll] = doble.llamadas;
  assert.equal(ll.url, URL_MENSAJES);
  assert.equal(ll.headers["x-api-key"], ENTORNO_HABILITADO.ANTHROPIC_API_KEY);
  assert.equal(ll.headers["anthropic-version"], "2023-06-01");
  assert.equal(ll.cuerpo.model, "modelo-redactor-prueba");
  assert.equal(ll.cuerpo.max_tokens, 900);
  assert.equal(ll.cuerpo.system, "Sos un sommelier.");
  assert.deepEqual(ll.cuerpo.messages, [{ role: "user", content: "¿Qué es un vino de guarda?" }]);
  assert.equal("tools" in ll.cuerpo, false);
  // 5000×3 + 700×15 + 2000×0,3 (US$/M) = 0,0261
  assert.deepEqual(r.registro, {
    tarea: "redactor", modelo: "modelo-redactor-prueba", tokensEntrada: 5000, tokensSalida: 700,
    tokensCacheLectura: 2000, tokensCacheEscritura: 0, costoUsd: 0.0261, latenciaMs: 150, estado: "ok", codigo: null,
  });
});

test("JSON con validación: devuelve el valor validado; intérprete usa su modelo y su tope", async () => {
  const validar = (v) => (v?.intencion === "elegir" ? { ok: true, valor: { intencion: "elegir" } } : { ok: false, errores: ["intención"] });
  const { c, doble } = cliente([respuestaTexto('```json\n{"intencion":"elegir","extra":1}\n```')]);
  const r = await c.llamar(pedidoJson(validar), c.nuevoTurno());
  assert.equal(r.ok, true);
  assert.deepEqual(r.valor, { intencion: "elegir" });
  assert.equal(doble.llamadas[0].cuerpo.model, "modelo-interprete-prueba");
  assert.equal(doble.llamadas[0].cuerpo.max_tokens, 400);
});

test("JSON que no valida o no parsea → respuesta inválida, degradar, con el uso registrado", async () => {
  const { c } = cliente([respuestaTexto('{"intencion":"otra"}'), respuestaTexto("no es json")]);
  const validar = (v) => (v?.intencion === "elegir" ? { ok: true, valor: v } : { ok: false, errores: ["intención"] });
  const a = await c.llamar(pedidoJson(validar), c.nuevoTurno());
  assert.deepEqual([a.ok, a.codigo, a.degradar], [false, CODIGOS_IA.RESPUESTA_INVALIDA, true]);
  assert.deepEqual(a.errores, ["intención"]);
  assert.equal(a.registro.tokensEntrada, 1000);
  assert.ok(a.registro.costoUsd > 0);
  const b = await c.llamar(pedidoJson(), c.nuevoTurno());
  assert.equal(b.codigo, CODIGOS_IA.RESPUESTA_INVALIDA);
});

test("respuesta cortada por max_tokens → truncada (no se usa a medias)", async () => {
  const { c } = cliente([respuestaTexto('{"intencion":', { stop: "max_tokens" })]);
  const r = await c.llamar(pedidoJson(), c.nuevoTurno());
  assert.equal(r.codigo, CODIGOS_IA.RESPUESTA_TRUNCADA);
});

test("tiempo límite: aborta la llamada y responde ia_tiempo_agotado", async () => {
  const { c } = cliente([{ demorarMs: 5000 }], { ...ENTORNO_HABILITADO, QT_IA_TIEMPO_LIMITE_MS: "1000" }, () => Date.now());
  const inicio = Date.now();
  const r = await c.llamar(pedidoTexto, c.nuevoTurno());
  assert.equal(r.codigo, CODIGOS_IA.TIEMPO_AGOTADO);
  assert.equal(r.degradar, true);
  assert.ok(Date.now() - inicio < 3000);
});

test("errores HTTP del proveedor se clasifican sin exponer el cuerpo", async () => {
  const casos = [[401, CODIGOS_IA.CREDENCIAL_RECHAZADA], [403, CODIGOS_IA.CREDENCIAL_RECHAZADA], [429, CODIGOS_IA.LIMITE_PROVEEDOR], [500, CODIGOS_IA.PROVEEDOR_NO_DISPONIBLE], [529, CODIGOS_IA.PROVEEDOR_NO_DISPONIBLE], [400, CODIGOS_IA.PEDIDO_RECHAZADO]];
  const { c } = cliente(casos.map(([status]) => ({ status, cuerpo: { error: { message: "detalle interno con datos" } } })));
  for (const [status, codigo] of casos) {
    const r = await c.llamar(pedidoTexto, c.nuevoTurno());
    assert.equal(r.codigo, codigo, String(status));
    assert.equal(r.status, status);
    assert.ok(!JSON.stringify(r).includes("detalle interno"));
  }
});

test("error de red y cuerpo ilegible", async () => {
  const { c } = cliente([{ lanzar: new TypeError("fetch failed") }, { status: 200, jsonInvalido: true }, { status: 200, cuerpo: { usage: {} } }]);
  assert.equal((await c.llamar(pedidoTexto, c.nuevoTurno())).codigo, CODIGOS_IA.RED);
  assert.equal((await c.llamar(pedidoTexto, c.nuevoTurno())).codigo, CODIGOS_IA.RESPUESTA_INVALIDA);
  assert.equal((await c.llamar(pedidoTexto, c.nuevoTurno())).codigo, CODIGOS_IA.RESPUESTA_INVALIDA);
});

test("sin herramientas: un pedido con tools o herramientas se rechaza sin llamar", async () => {
  const { c, doble } = cliente([]);
  for (const extra of [{ tools: [{ type: "web_search" }] }, { herramientas: [] }]) {
    const r = await c.llamar({ ...pedidoTexto, ...extra }, c.nuevoTurno());
    assert.equal(r.codigo, CODIGOS_IA.PEDIDO_INVALIDO);
  }
  assert.equal(doble.llamadas.length, 0);
});

test("pedidos mal formados se rechazan sin llamar", async () => {
  const { c, doble } = cliente([]);
  const malos = [
    null,
    { ...pedidoTexto, tarea: "buscador" },
    { ...pedidoTexto, sistema: " " },
    { ...pedidoTexto, mensajes: [] },
    { ...pedidoTexto, mensajes: [{ rol: "assistant", texto: "hola" }] },
    { ...pedidoTexto, mensajes: [{ rol: "system", texto: "x" }] },
    { ...pedidoTexto, formato: "xml" },
    { ...pedidoTexto, validar: () => ({ ok: true }) },
  ];
  for (const p of malos) assert.equal((await c.llamar(p, c.nuevoTurno())).codigo, CODIGOS_IA.PEDIDO_INVALIDO);
  assert.equal((await c.llamar(pedidoTexto)).codigo, CODIGOS_IA.PEDIDO_INVALIDO, "sin presupuesto de turno");
  assert.equal(doble.llamadas.length, 0);
});

test("entrada que supera el tope de caracteres no se envía", async () => {
  const { c, doble } = cliente([], { ...ENTORNO_HABILITADO, QT_IA_MAX_CARACTERES_ENTRADA: "1000" });
  const r = await c.llamar({ ...pedidoTexto, mensajes: [{ rol: "user", texto: "x".repeat(1000) }] }, c.nuevoTurno());
  assert.equal(r.codigo, CODIGOS_IA.ENTRADA_EXCEDIDA);
  assert.equal(doble.llamadas.length, 0);
});

test("máximo de llamadas por turno: la tercera no se hace", async () => {
  const { c, doble } = cliente([respuestaTexto("uno"), respuestaTexto("dos"), respuestaTexto("tres")]);
  const turno = c.nuevoTurno();
  assert.equal((await c.llamar(pedidoTexto, turno)).ok, true);
  assert.equal((await c.llamar(pedidoTexto, turno)).ok, true);
  assert.equal((await c.llamar(pedidoTexto, turno)).codigo, CODIGOS_IA.LLAMADAS_EXCEDIDAS);
  assert.equal(doble.llamadas.length, 2);
  assert.equal((await c.llamar(pedidoTexto, c.nuevoTurno())).ok, true, "un turno nuevo tiene su propio presupuesto");
});

test("verificarCuota usa los límites configurados", () => {
  const { c } = cliente([], { ...ENTORNO_HABILITADO, QT_IA_TURNOS_USUARIO_DIA: "2" });
  assert.equal(c.verificarCuota({ turnosUsuarioDia: 1, turnosUsuarioMes: 1, costoGlobalMesUsd: 0 }).permitido, true);
  assert.equal(c.verificarCuota({ turnosUsuarioDia: 2, turnosUsuarioMes: 2, costoGlobalMesUsd: 0 }).codigo, CODIGOS_CUOTA.USUARIO_DIA);
  assert.equal(c.verificarCuota(null).codigo, CODIGOS_CUOTA.USO_NO_DISPONIBLE);
});

test("extraerJson: JSON solo o en cerco; otro texto falla", () => {
  assert.deepEqual(extraerJson('{"a":1}').valor, { a: 1 });
  assert.deepEqual(extraerJson('```\n[1,2]\n```').valor, [1, 2]);
  assert.equal(extraerJson("Claro: {\"a\":1}").ok, false);
});

// --- uso.js con un cliente supabase simulado ------------------------------------

test("leerUsoIA: llama a qt_ai_usage con los inicios de período y normaliza", async () => {
  let llamada;
  const admin = { rpc: async (fn, args) => { llamada = { fn, args }; return { data: [{ user_turns_day: 3, user_turns_month: "12", global_cost_month: "4.250000" }], error: null }; } };
  const r = await leerUsoIA(admin, { userId: "u1", ahoraMs: Date.UTC(2026, 10, 27, 23, 0), zona: "America/Argentina/Buenos_Aires" });
  assert.deepEqual(r, { ok: true, uso: { turnosUsuarioDia: 3, turnosUsuarioMes: 12, costoGlobalMesUsd: 4.25 } });
  assert.deepEqual(llamada, { fn: "qt_ai_usage", args: { p_user_id: "u1", p_day_start: "2026-11-27T03:00:00.000Z", p_month_start: "2026-11-01T03:00:00.000Z" } });
});

test("leerUsoIA: función inexistente, error o datos raros → no disponible", async () => {
  const z = "America/Argentina/Buenos_Aires";
  for (const admin of [
    { rpc: async () => ({ data: null, error: { code: "PGRST202" } }) },
    { rpc: async () => { throw new Error("red"); } },
    { rpc: async () => ({ data: [{ user_turns_day: null, user_turns_month: 1, global_cost_month: 0 }], error: null }) },
    { rpc: async () => ({ data: [], error: null }) },
  ]) {
    assert.deepEqual(await leerUsoIA(admin, { userId: "u1", ahoraMs: 0, zona: z }), { ok: false });
  }
});
