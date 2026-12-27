// 7.4-B2.4: preguntas enológicas en la acción «turno», con el handler real
// sobre el doble de Supabase en memoria y respondedores dobles. Sin IA real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearHandler } from "../../api/que-tomo.js";
import { TEXTOS } from "../../api/_que-tomo/turno.js";
import { CODIGOS_PREGUNTA, crearRespondedorIA } from "../../api/_que-tomo/preguntas.js";
import { crearClienteIA } from "../../api/_ia/cliente.js";
import { crearBase, resFalsa, ENTORNO } from "./supabase_en_memoria.mjs";
import { verificarInvariantes } from "./conversacion/invariantes.mjs";
import { ENTORNO_HABILITADO, crearDobleProveedor, respuestaTexto } from "./ia/doble_proveedor.mjs";
import { respondedorDoble, respondedorConFalla, general, GUARDA } from "./preguntas_dobles.mjs";

const v = (n) => `c7424000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const AUTH = { authorization: "Bearer token-bueno" };
// Valores distintivos para comprobar que nada de la cava sale al modelo.
const VINOS = [
  { id: v(1), nombre: "SECRETOVINO Reserva", bodega: "SECRETOBODEGA", varietal: "Malbec", region: "SECRETOREGION", maridaje: "SECRETOMARIDAJE", stock: 7, favorito: true, puntuaciones: [4.5], precio: 98765 },
  { id: v(2), nombre: "SECRETOVINO Pinot", varietal: "Pinot Noir", stock: 1, puntuaciones: [4] },
];
const PREFERENCIAS = { onboarding_status: "completed", wine_types_answer: "answered", preferred_wine_types: ["tinto"], exploration_open: true, preferred_grapes: ["cabernet_franc"], knowledge_level: "intermediate", updated_at: "2026-11-15T10:00:00Z" };
const PERFIL = { vinos: VINOS };

const interprete = async ({ texto }) => {
  const intencion = /compar|diferencia/i.test(texto) ? "comparar" : /abro|tomar hoy/i.test(texto) ? "elegir" : "aprender";
  return { ok: true, valor: { version: 1, intenciones: [intencion], puerta: intencion === "elegir" ? "cellar" : null, requiereAclaracion: false } };
};

function crear({ escenario = { vinos: VINOS, preferencias: PREFERENCIAS }, ...deps } = {}) {
  const base = crearBase(escenario);
  const handler = crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente, interprete, ...deps });
  const enviar = async (body) => {
    const res = resFalsa();
    await handler({ method: "POST", headers: AUTH, body: { accion: "turno", ...body } }, res);
    return res;
  };
  return { base, enviar };
}
const asistenteDe = (base, sid) => base.tablas.recommendation_turns.filter((t) => t.session_id === sid && t.role === "assistant").at(-1);

test("QT-10: responde sin recomendaciones, con una afirmación general, y queda en el historial", async () => {
  const { respondedor, llamadas } = respondedorDoble(general(GUARDA));
  const { base, enviar } = crear({ respondedor });
  const r = await enviar({ texto: "¿Qué es un vino de guarda?" });
  assert.equal(r.codigo, 200);
  assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.puerta, r.cuerpo.texto], ["ok", "responde", "open", GUARDA]);
  assert.deepEqual([r.cuerpo.recomendaciones, r.cuerpo.descubrimiento, r.cuerpo.avisos, r.cuerpo.accionesEjecutadas], [[], [], [], []]);
  assert.deepEqual(r.cuerpo.afirmaciones, [{ categoria: "general", tipo: "respuesta", fuente: "conocimiento_general", texto: GUARDA }]);
  assert.deepEqual(verificarInvariantes(r.cuerpo, { perfil: PERFIL }), []);
  const t = asistenteDe(base, r.cuerpo.sesionId);
  assert.deepEqual([t.content, t.status, t.error_code ?? null, t.ai_calls], [GUARDA, "ok", null, 0]);
  assert.equal(base.tablas.recommendation_items.length, 0);
  assert.equal(llamadas.length, 1);
});

test("comparación y continuidad: el segundo turno recibe el intercambio anterior, no el mensaje actual repetido", async () => {
  const { respondedor, llamadas } = respondedorDoble((e) => general(`Respuesta a: ${e.pregunta}`));
  const { enviar } = crear({ respondedor });
  const a = await enviar({ texto: "¿Qué diferencia hay entre Malbec y Merlot?" });
  assert.equal(a.cuerpo.interpretacion.intenciones[0], "comparar");
  const b = await enviar({ sesionId: a.cuerpo.sesionId, texto: "¿Y cuál es más suave?" });
  assert.deepEqual([b.cuerpo.resultado, b.cuerpo.turno], ["responde", 4]);
  assert.deepEqual(llamadas[0].conversacion, []);
  assert.deepEqual(llamadas[1], {
    version: 1, pregunta: "¿Y cuál es más suave?",
    conversacion: [{ de: "persona", texto: "¿Qué diferencia hay entre Malbec y Merlot?" }, { de: "asistente", texto: a.cuerpo.texto }],
  });
});

test("después de una recomendación, la pregunta conserva la puerta y el estado; luego se puede volver a la cava", async () => {
  const { respondedor } = respondedorDoble(general(GUARDA));
  const { enviar } = crear({ respondedor });
  const a = await enviar({ puerta: "cellar" });
  const b = await enviar({ sesionId: a.cuerpo.sesionId, texto: "¿Qué es un vino de guarda?" });
  assert.deepEqual([b.cuerpo.puerta, b.cuerpo.estadoSesion.puerta_actual, b.cuerpo.resultado], ["cellar", "cellar", "responde"]);
  const c = await enviar({ sesionId: a.cuerpo.sesionId, texto: "¿Qué abro?" });
  assert.equal(c.cuerpo.resultado, "recomienda");
});

test("alcances «cava» y «externo»: aclaración aprobada delante de la orientación", async () => {
  const textos = {
    cava: "Puedo orientarte en general, aunque para esta consulta no estoy teniendo en cuenta los vinos de tu cava.",
    externo: "Puedo orientarte sobre estilos y variedades, aunque no cuento con información comercial actualizada ni sobre etiquetas específicas fuera de tu cava.",
  };
  for (const [a, aclaracion] of Object.entries(textos)) {
    const { respondedor } = respondedorDoble({ v: 1, a, t: GUARDA });
    const r = await crear({ respondedor }).enviar({ texto: "pregunta" });
    assert.equal(r.cuerpo.texto, `${aclaracion} ${GUARDA}`);
    assert.equal(r.cuerpo.afirmaciones[0].texto, GUARDA);
    assert.deepEqual(verificarInvariantes(r.cuerpo, { perfil: PERFIL }), []);
  }
});

test("fallas con la capacidad habilitada: texto aprobado, 200 y turno degraded con el código", async () => {
  for (const [respondedor, codigo] of [
    [respondedorConFalla(null), CODIGOS_PREGUNTA.ERROR],
    [respondedorConFalla("ia_tiempo_agotado"), "ia_tiempo_agotado"],
    [respondedorDoble(general("El Malbec es tu favorito.")).respondedor, CODIGOS_PREGUNTA.INVALIDA],
    [respondedorDoble({ v: 1, a: "general", t: "x", wineId: v(1) }).respondedor, CODIGOS_PREGUNTA.INVALIDA],
  ]) {
    const { base, enviar } = crear({ respondedor });
    const r = await enviar({ texto: "¿Qué es el tanino?" });
    assert.equal(r.codigo, 200);
    assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.texto, r.cuerpo.afirmaciones],
      ["degradado", "informa_estado", "No pude responder tu pregunta en este momento. Probá de nuevo en un rato.", []]);
    const t = asistenteDe(base, r.cuerpo.sesionId);
    assert.deepEqual([t.status, t.error_code], ["degraded", codigo]);
  }
});

test("capacidad deshabilitada: el handler por defecto informa como antes, no llama al respondedor ni a la red", async () => {
  const { respondedor, llamadas } = respondedorDoble(general(GUARDA), { habilitado: false });
  let red = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => { red += 1; throw new Error("no debería llamarse"); };
  try {
    for (const deps of [{}, { respondedor }]) {
      const r = await crear(deps).enviar({ texto: "¿Qué es un vino de guarda?" });
      assert.deepEqual([r.cuerpo.resultado, r.cuerpo.texto], ["informa_estado", TEXTOS.preguntasNoDisponibles]);
    }
  } finally { globalThis.fetch = original; }
  assert.deepEqual([llamadas.length, red], [0, 0]);
});

test("QT-16 y viewer: las preguntas no leen la biblioteca, así que no dependen de ella", async () => {
  for (const escenario of [{ vinos: VINOS }, { rol: "viewer", vinos: VINOS }]) {
    const { respondedor } = respondedorDoble(general(GUARDA));
    const { base, enviar } = crear({ escenario, respondedor });
    base.fallar("wines:select");
    const r = await enviar({ texto: "¿Qué es un vino de guarda?" });
    assert.deepEqual([r.codigo, r.cuerpo.resultado], [200, "responde"]);
  }
});

// --- sin vinos elegibles (QT-11) ---------------------------------------------------------

const INVITACION = "Si querés, puedo orientarte sobre qué estilos o variedades buscar.";
const SIN_ELEGIBLES = {
  biblioteca_vacia: { vinos: [] },
  sin_stock: { vinos: [{ ...VINOS[0], stock: 0 }] },
};

test("QT-11: texto escrito y capacidad habilitada → texto del motivo + invitación, sin llamar al respondedor", async () => {
  for (const [motivo, escenario] of Object.entries(SIN_ELEGIBLES)) {
    const { respondedor, llamadas } = respondedorDoble(general(GUARDA));
    const { base, enviar } = crear({ escenario, respondedor });
    const r = await enviar({ texto: "¿Qué abro hoy?" });
    assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.recomendaciones], ["sin_candidatos", "informa_estado", []]);
    assert.equal(r.cuerpo.texto, `${TEXTOS.sinCandidatos[motivo]} ${INVITACION}`);
    assert.equal(llamadas.length, 0, "no se genera orientación en el mismo turno");
    assert.equal(asistenteDe(base, r.cuerpo.sesionId).content, r.cuerpo.texto);
    // la conversación sigue y la pregunta se responde
    const s = await enviar({ sesionId: r.cuerpo.sesionId, texto: "¿Qué estilos son frescos?" });
    assert.equal(s.cuerpo.resultado, "responde");
    assert.equal(llamadas[0].conversacion.at(-1).texto, r.cuerpo.texto);
  }
});

test("QT-11: sin la capacidad, o con el chip, no hay invitación", async () => {
  for (const [motivo, escenario] of Object.entries(SIN_ELEGIBLES)) {
    const sin = await crear({ escenario }).enviar({ texto: "¿Qué abro hoy?" });
    const apagado = await crear({ escenario, respondedor: respondedorDoble(general("x"), { habilitado: false }).respondedor }).enviar({ texto: "¿Qué abro hoy?" });
    const chip = await crear({ escenario, respondedor: respondedorDoble(general("x")).respondedor }).enviar({ puerta: "cellar" });
    for (const r of [sin, apagado, chip]) assert.equal(r.cuerpo.texto, TEXTOS.sinCandidatos[motivo]);
  }
});

test("los cinco motivos conservan su texto y admiten la invitación", async () => {
  const { atenderTurno } = await import("../../api/_que-tomo/turno.js");
  for (const motivo of Object.keys(TEXTOS.sinCandidatos)) {
    const base = crearBase({ vinos: VINOS });
    const r = await atenderTurno({
      userClient: base.crearCliente("u", "anon"), admin: () => base.crearCliente("u", ENTORNO.SUPABASE_SERVICE_ROLE_KEY),
      userId: "00000000-0000-0000-0000-00000000c741", rol: "editor", turno: { sesionId: null, texto: "¿Qué abro?", puerta: null },
      interprete, respondedor: respondedorDoble(general("x")).respondedor,
      prepararCava: () => ({ ok: true, sinCandidatos: { motivo } }), correrMotorCava: async () => assert.fail("no corre el motor"),
    });
    assert.equal(r.cuerpo.texto, `${TEXTOS.sinCandidatos[motivo]} ${INVITACION}`, motivo);
  }
});

test("QT-16: con error de lectura no hay invitación ni «cava vacía»", async () => {
  const { base, enviar } = crear({ respondedor: respondedorDoble(general("x")).respondedor });
  base.fallar("wines:select");
  const r = await enviar({ texto: "¿Qué abro hoy?" });
  assert.deepEqual([r.cuerpo.estado, r.cuerpo.texto], ["error", TEXTOS.errorLectura]);
});

// --- extremo a extremo con el cliente de B1 y el proveedor simulado ---------------------------

function conProveedor(respuestas, entorno = ENTORNO_HABILITADO) {
  const doble = crearDobleProveedor(respuestas);
  const cliente = crearClienteIA({ entorno, fetchImpl: doble.fetchImpl });
  return { doble, cliente };
}

test("privacidad efectiva: tras una recomendación, el pedido HTTP al proveedor no contiene ningún dato estructurado de la cava", async () => {
  const { doble, cliente } = conProveedor([respuestaTexto(JSON.stringify(general(GUARDA)))]);
  const { base, enviar } = crear({ respondedor: crearRespondedorIA(cliente) });
  base.tablas.consumos.forEach((c) => { c.comentario = "SECRETOCOMENTARIO"; c.comida = "SECRETOCOMIDA"; });
  const a = await enviar({ puerta: "cellar" });
  assert.match(JSON.stringify(a.cuerpo.recomendaciones), /SECRETOVINO/, "la recomendación sí muestra el vino a la persona");
  const e = await enviar({ sesionId: a.cuerpo.sesionId, texto: "¿Qué abro?" });
  assert.equal(e.cuerpo.resultado, "recomienda");
  await enviar({ sesionId: a.cuerpo.sesionId, texto: "¿Qué es un vino de guarda?" });
  assert.equal(doble.llamadas.length, 1);
  const crudo = JSON.stringify(doble.llamadas[0].cuerpo);
  assert.doesNotMatch(crudo, /SECRETO|98765|cabernet_franc|favorito:|puntuacion|stock/i);
  assert.doesNotMatch(crudo, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i);
  const mensaje = JSON.parse(doble.llamadas[0].cuerpo.messages[0].content);
  assert.deepEqual(Object.keys(mensaje), ["pregunta", "conversacion"]);
  assert.ok(mensaje.conversacion.length >= 3, "el historial sí viaja");
  assert.ok(mensaje.conversacion.every((m) => Object.keys(m).join() === "de,texto"));
});

test("uso de IA: tarea «pregunta», una llamada, sin contenido en el registro", async () => {
  const { cliente } = conProveedor([respuestaTexto(JSON.stringify(general(GUARDA)), { usage: { input_tokens: 900, output_tokens: 80 } })]);
  const { base, enviar } = crear({ respondedor: crearRespondedorIA(cliente) });
  const r = await enviar({ texto: "¿Qué es un vino de guarda?" });
  const t = asistenteDe(base, r.cuerpo.sesionId);
  assert.deepEqual([t.ai_calls, t.input_tokens, t.output_tokens, t.ai_detail[0].tarea, t.ai_detail[0].prompt], [1, 900, 80, "pregunta", "preg-1-provisional"]);
  assert.ok(t.cost_usd > 0);
  assert.doesNotMatch(JSON.stringify(t.ai_detail), /guarda/);
});

test("límite de llamadas: con las 2 del turno usadas, no hay tercera y no se registra uso", async () => {
  const { doble, cliente } = conProveedor([]);
  const presupuestoTurno = cliente.nuevoTurno();
  presupuestoTurno.consumir(); presupuestoTurno.consumir();
  const { base, enviar } = crear({ respondedor: crearRespondedorIA(cliente, { presupuestoTurno }) });
  const r = await enviar({ texto: "¿Qué es el tanino?" });
  const t = asistenteDe(base, r.cuerpo.sesionId);
  assert.deepEqual([r.cuerpo.texto, t.error_code, t.ai_calls, doble.llamadas.length], [TEXTOS.preguntaFallida, "ia_llamadas_por_turno_excedidas", 0, 0]);
});

test("respuesta inválida del proveedor: el gasto se registra aunque el turno quede degradado; sin reintento", async () => {
  const { doble, cliente } = conProveedor([respuestaTexto("no es json")]);
  const { base, enviar } = crear({ respondedor: crearRespondedorIA(cliente) });
  const r = await enviar({ texto: "¿Qué es el tanino?" });
  const t = asistenteDe(base, r.cuerpo.sesionId);
  assert.deepEqual([t.status, t.error_code, t.ai_calls, doble.llamadas.length], ["degraded", "ia_respuesta_invalida", 1, 1]);
  assert.ok(t.cost_usd > 0);
});
