// 7.4-B2.1: acción «turno» de POST /api/que-tomo (SalidaTurno v1) sobre el
// doble de Supabase en memoria, que emula qt_registrar_turno con su misma
// semántica (todo o nada, revisión, permisos). La versión con PostgreSQL y
// PostgREST reales está en turno.integracion.test.mjs; la función SQL se
// prueba en supabase/propuestas/7_4_B2_1/prueba_20261212000000.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearHandler } from "../../api/que-tomo.js";
import { validarTurno, VERSION_SALIDA_TURNO, TEXTOS, INACTIVIDAD_MS, introDeRecomendacion } from "../../api/_que-tomo/turno.js";
import {
  interpretar, validarInterpretacion, interpretacionDeChip, interpreteSinIA, MOTIVOS_DEGRADADO,
} from "../../api/_que-tomo/interprete.js";
import { contextoInicial, siguienteContexto, estadoSesionPublico, esContextoConversacion } from "../../api/_que-tomo/estado.js";
import { crearBase, resFalsa, ENTORNO, USUARIO } from "./supabase_en_memoria.mjs";
import { verificarInvariantes } from "./conversacion/invariantes.mjs";

const v = (n) => `c7420000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const AUTH = { authorization: "Bearer token-bueno" };
const VINOS = [
  { id: v(1), nombre: "PRUEBA Malbec Reserva", varietal: "Malbec", stock: 2, favorito: true, puntuaciones: [4.5, 5] },
  { id: v(2), nombre: "PRUEBA Pinot Noir", varietal: "Pinot Noir", stock: 1, puntuaciones: [4] },
  { id: v(3), nombre: "PRUEBA Torrontés", varietal: "Torrontés", stock: 0, puntuaciones: [4] },
  { id: v(4), nombre: "PRUEBA Chardonnay", varietal: "Chardonnay", stock: 2, puntuaciones: [3.5] },
];
const PERFIL_INV = { vinos: VINOS.map((x) => ({ ...x, puntuaciones: x.puntuaciones || [] })) };

function crear(escenario = { vinos: VINOS }, deps = {}) {
  const base = crearBase(escenario);
  const handler = crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente, ...deps });
  const enviar = async (body) => {
    const res = resFalsa();
    await handler({ method: "POST", headers: AUTH, body: { accion: "turno", ...body } }, res);
    return res;
  };
  return { base, enviar };
}
const turnosDe = (base, sid) => base.tablas.recommendation_turns.filter((t) => t.session_id === sid).sort((a, b) => a.turn_no - b.turn_no);

// Intérprete doble (determinista, sin IA): solo frases de prueba.
const DOBLE = {
  "que abro de mi cava?": { intenciones: ["elegir"], puerta: "cellar" },
  "que es un vino de guarda?": { intenciones: ["aprender"], puerta: null },
  "abri el malbec": { intenciones: ["accion"], puerta: "cellar" },
  "tinto o blanco?": { intenciones: ["elegir"], puerta: "cellar", requiereAclaracion: true, pregunta: "¿Preferís tinto o blanco?" },
};
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[¿¡]/g, "").trim();
async function interpreteDoble({ texto }) {
  const d = DOBLE[norm(texto)];
  if (!d) return { ok: false, motivo: "sin_coincidencia" };
  return { ok: true, valor: { version: 1, requiereAclaracion: false, ...d } };
}

// --- validación de entrada -------------------------------------------------------

test("validarTurno: texto o puerta, límites y claves ajenas", () => {
  assert.equal(validarTurno({ puerta: "cellar" }).ok, true);
  assert.deepEqual(validarTurno({ texto: "  hola  " }).turno, { sesionId: null, texto: "hola", puerta: null });
  const codigo = (b) => validarTurno(b).codigo;
  assert.equal(codigo({}), "turno_vacio");
  assert.equal(codigo({ texto: "   " }), "turno_vacio");
  assert.equal(codigo({ texto: 3 }), "texto_invalido");
  assert.equal(codigo({ texto: "x".repeat(1001) }), "texto_demasiado_largo");
  assert.equal(codigo({ puerta: "open" }), "puerta_invalida");
  assert.equal(codigo({ puerta: "bodega" }), "puerta_invalida");
  assert.equal(codigo({ puerta: "cellar", sesionId: "no-uuid" }), "sesion_invalida");
  assert.equal(codigo({ puerta: "cellar", wineId: v(1) }), "turno_invalido");
  assert.equal(codigo({ puerta: "cellar", restriccion: {} }), "turno_invalido");
});

test("endpoint: entrada inválida → 400 sin escrituras", async () => {
  const { base, enviar } = crear();
  for (const [body, cod] of [[{}, "turno_vacio"], [{ texto: "x".repeat(1001) }, "texto_demasiado_largo"], [{ puerta: "x" }, "puerta_invalida"]]) {
    const r = await enviar(body);
    assert.equal(r.codigo, 400);
    assert.equal(r.cuerpo.codigo, cod);
  }
  assert.equal(base.escrituras.length, 0);
});

// --- intérprete y estado ------------------------------------------------------------

test("intérprete: chip determinista; texto sin IA → degradado; salidas inválidas → degradado", async () => {
  assert.deepEqual(interpretacionDeChip("food"), { version: 1, origen: "chip", intenciones: ["maridar"], puerta: "food", requiereAclaracion: false });
  assert.deepEqual(await interpretar({ texto: null, puerta: "cellar" }), { ok: true, valor: interpretacionDeChip("cellar") });
  const sinIA = await interpretar({ texto: "qué abro", puerta: null });
  assert.deepEqual([sinIA.ok, sinIA.degradado, sinIA.motivo], [false, true, MOTIVOS_DEGRADADO.SIN_IA]);
  assert.deepEqual(await interpreteSinIA(), { ok: false, motivo: MOTIVOS_DEGRADADO.SIN_IA });
  const lanza = await interpretar({ interprete: async () => { throw new Error("x"); }, texto: "hola" });
  assert.equal(lanza.motivo, MOTIVOS_DEGRADADO.ERROR);
  const conId = await interpretar({ interprete: async () => ({ ok: true, valor: { version: 1, intenciones: ["elegir"], puerta: "cellar", requiereAclaracion: false, wineId: v(1) } }), texto: "hola" });
  assert.equal(conId.motivo, MOTIVOS_DEGRADADO.INVALIDA);
});

test("validarInterpretacion: estructura cerrada, sin identificadores", () => {
  const ok = { version: 1, origen: "texto", intenciones: ["elegir", "aprender"], puerta: null, requiereAclaracion: false };
  assert.equal(validarInterpretacion(ok).ok, true);
  for (const mal of [
    { ...ok, extra: 1 },
    { ...ok, version: 2 },
    { ...ok, intenciones: [] },
    { ...ok, intenciones: ["elegir", "elegir"] },
    { ...ok, intenciones: ["vender"] },
    { ...ok, puerta: "bodega" },
    { ...ok, requiereAclaracion: true },
    { ...ok, requiereAclaracion: true, pregunta: `¿Este? ${v(1)}` },
    { ...ok, pregunta: "x".repeat(301) },
  ]) assert.equal(validarInterpretacion(mal).ok, false, JSON.stringify(mal));
});

test("estado: inicial, siguiente sin revision ni tanda, público", () => {
  const c = contextoInicial("food");
  assert.deepEqual(c, { version_contexto: 2, entrada: "que_tomo", puerta_actual: "food", comun: { excluidos: [] }, cava: { filtros: [] }, comida: null, descubrimiento: { nivel: 1 } });
  assert.equal(esContextoConversacion(c), false, "sin revisión todavía no es una conversación registrada");
  assert.equal(esContextoConversacion({ ...c, revision: 3 }), true);
  assert.equal(esContextoConversacion({ entrada: "elegir_de_mi_cava", revision: 1 }), false);
  const s = siguienteContexto({ ...c, revision: 3, tanda: 2 }, { puerta: "cellar" });
  assert.equal(s.revision, undefined);
  assert.equal(s.tanda, undefined);
  assert.equal(s.puerta_actual, "cellar");
  assert.deepEqual(estadoSesionPublico({ ...c, revision: 3 }), { revision: 3, puerta_actual: "food", excluidos: [], filtros: [], comida: null, comidaAplicada: false, descubrimiento: { nivel: 1 } });
});

// --- recorrido con el endpoint -------------------------------------------------------

test("chip «Elegir de mi cava»: recomienda, SalidaTurno v1 completa y un intercambio registrado", async () => {
  const { base, enviar } = crear();
  const r = await enviar({ puerta: "cellar" });
  assert.equal(r.codigo, 200);
  const s = r.cuerpo;
  assert.equal(s.version, VERSION_SALIDA_TURNO);
  assert.deepEqual([s.estado, s.resultado, s.puerta, s.turno], ["ok", "recomienda", "cellar", 2]);
  assert.deepEqual(s.interpretacion, interpretacionDeChip("cellar"));
  assert.equal(s.recomendaciones[0].wineId, v(1));
  assert.equal(s.recomendaciones[0].rol, "principal");
  assert.ok(s.recomendaciones.every((x) => typeof x.itemId === "string"));
  assert.ok(!s.recomendaciones.some((x) => x.wineId === v(3)), "sin stock no se ofrece");
  assert.ok(s.afirmaciones.length && s.afirmaciones.every((a) => a.categoria === "verificado"));
  assert.deepEqual([s.descubrimiento, s.accionPendiente, s.seleccion, s.accionesEjecutadas, s.avisos], [[], null, null, [], []]);
  assert.deepEqual(s.estadoSesion, { revision: 1, puerta_actual: "cellar", excluidos: [], filtros: [], comida: null, comidaAplicada: false, descubrimiento: { nivel: 1 } });
  // 7.4-B2.2 (B): introducción breve, sin nombres ni explicaciones.
  assert.equal(s.texto, introDeRecomendacion(s.recomendaciones.length));
  assert.ok(!s.recomendaciones.some((x) => s.texto.includes(x.vino.nombre)), "el texto no repite los vinos");
  // 7.4-B2.2 (A): explicación individual, no vacía.
  assert.ok(s.recomendaciones.every((x) => typeof x.explicacion === "string" && x.explicacion.trim().length > 0));
  assert.deepEqual(verificarInvariantes(s, { perfil: PERFIL_INV }), []);

  const [sesion] = base.tablas.recommendation_sessions;
  assert.deepEqual([sesion.id, sesion.user_id, sesion.mode, sesion.status, sesion.initial_input], [s.sesionId, USUARIO, "cellar", "active", null]);
  assert.deepEqual([sesion.context.version_contexto, sesion.context.revision, sesion.context.tanda], [2, 1, 1]);
  const t = turnosDe(base, s.sesionId);
  assert.deepEqual(t.map((x) => `${x.turn_no}:${x.role}:${x.door}:${x.batch_no}`), ["1:user:cellar:null", "2:assistant:cellar:1"]);
  assert.equal(t[0].content, null, "el chip no tiene texto");
  assert.equal(t[1].status, "ok");
  assert.equal(base.tablas.recommendation_items.length, s.recomendaciones.length);
  assert.deepEqual(base.escrituras.map((w) => w.tabla).sort(), ["recommendation_items", "recommendation_sessions", "recommendation_turns"]);
  // 7.4-B2.2 (C): la explicación presentada queda guardada junto a su evidencia.
  for (const rec of s.recomendaciones) {
    const item = base.tablas.recommendation_items.find((i) => i.id === rec.itemId);
    assert.equal(item.grounding.explicacion, rec.explicacion);
    assert.ok(Array.isArray(item.grounding.afirmaciones) && item.grounding.afirmaciones.length > 0, "se conserva la evidencia");
  }
  assert.equal(t[1].content, s.texto, "se guarda la introducción presentada");
});

test("7.4-B2.2: introducción según la cantidad de recomendaciones", () => {
  assert.equal(introDeRecomendacion(1), "Esta es la botella de tu cava que te propongo.");
  assert.equal(introDeRecomendacion(2), "Te propongo esta botella de tu cava, y una alternativa por si preferís otra.");
  assert.equal(introDeRecomendacion(3), "Te propongo esta botella de tu cava, y dos alternativas por si preferís otra.");
});

test("texto sin IA: degradado informativo, sin recomendaciones; el texto queda registrado sin interpretación", async () => {
  const { base, enviar } = crear();
  const r = await enviar({ texto: "¿Qué abro hoy?" });
  assert.equal(r.codigo, 200);
  assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.puerta, r.cuerpo.interpretacion], ["degradado", "informa_estado", "open", null]);
  assert.deepEqual(r.cuerpo.recomendaciones, []);
  assert.deepEqual(r.cuerpo.avisos.map((a) => a.codigo), ["sin_ia"]);
  assert.equal(r.cuerpo.texto, TEXTOS.degradado);
  // 7.4-B2.2 (P1): solo menciona capacidades disponibles.
  assert.equal(TEXTOS.degradado, "Todavía no puedo interpretar mensajes escritos. Por ahora puedo elegir una botella de tu cava con la opción «Elegir de mi cava», al comienzo de cada conversación.");
  assert.doesNotMatch(TEXTOS.degradado, /Acompañar una comida|Quiero que me sorprendas|comida|sorprend/i);
  const [sesion] = base.tablas.recommendation_sessions;
  assert.deepEqual([sesion.mode, sesion.initial_input], ["open", "¿Qué abro hoy?"]);
  const t = turnosDe(base, sesion.id);
  assert.deepEqual(t.map((x) => [x.role, x.content, x.interpretation, x.status]),
    [["user", "¿Qué abro hoy?", null, "ok"], ["assistant", TEXTOS.degradado, null, "degraded"]]);
  assert.equal(base.tablas.recommendation_items.length, 0);
});

test("conversación: el segundo turno usa la revisión vigente, numera 3-4 y abre la tanda 2", async () => {
  const { base, enviar } = crear();
  const a = await enviar({ texto: "hola" });
  const b = await enviar({ sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.equal(b.codigo, 200);
  assert.deepEqual([b.cuerpo.turno, b.cuerpo.estadoSesion.revision, b.cuerpo.estadoSesion.puerta_actual], [4, 2, "cellar"]);
  const c = await enviar({ sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.deepEqual([c.cuerpo.turno, c.cuerpo.estadoSesion.revision], [6, 3]);
  const t = turnosDe(base, a.cuerpo.sesionId);
  assert.deepEqual(t.map((x) => x.turn_no), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(t.filter((x) => x.role === "assistant").map((x) => x.batch_no), [null, 1, 2]);
  assert.equal(base.tablas.recommendation_sessions.length, 1);
});

// 7.4-B2.3: el aviso sin_evaluacion («todavía no evalúo…») se reemplazó por
// evaluacion_no_disponible (texto aprobado): sin evaluador, el pedido escrito
// se resuelve con la regla vigente y el turno del asistente queda degradado.
test("intérprete doble: pedido escrito de la cava recomienda con aviso evaluacion_no_disponible; la pregunta y la acción solo informan", async () => {
  const { base, enviar } = crear(undefined, { interprete: interpreteDoble });
  const r = await enviar({ texto: "¿Qué abro de mi cava?" });
  assert.deepEqual([r.cuerpo.resultado, r.cuerpo.interpretacion.origen], ["recomienda", "texto"]);
  assert.deepEqual(r.cuerpo.avisos.map((a) => a.codigo), ["evaluacion_no_disponible"]);
  const asistente = turnosDe(base, r.cuerpo.sesionId).find((t) => t.role === "assistant");
  assert.deepEqual([asistente.status, asistente.error_code, asistente.ai_calls], ["degraded", "evaluacion_sin_ia", 0]);
  const q = await enviar({ sesionId: r.cuerpo.sesionId, texto: "¿Qué es un vino de guarda?" });
  assert.deepEqual([q.cuerpo.resultado, q.cuerpo.recomendaciones.length, q.cuerpo.texto], ["informa_estado", 0, TEXTOS.preguntasNoDisponibles]);
  const ac = await enviar({ sesionId: r.cuerpo.sesionId, texto: "Abrí el Malbec" });
  assert.deepEqual([ac.cuerpo.resultado, ac.cuerpo.accionesEjecutadas, ac.cuerpo.accionPendiente], ["informa_estado", [], null]);
  const acl = await enviar({ sesionId: r.cuerpo.sesionId, texto: "¿Tinto o blanco?" });
  assert.deepEqual([acl.cuerpo.estado, acl.cuerpo.resultado, acl.cuerpo.texto], ["aclaracion", "aclara", "¿Preferís tinto o blanco?"]);
  const consumosIniciales = VINOS.reduce((n, x) => n + (x.puntuaciones || []).length, 0);
  assert.equal(base.tablas.consumos.length, consumosIniciales, "no se registró ningún consumo nuevo");
  assert.ok(!base.escrituras.some((w) => ["consumos", "wine_privado", "user_knowledge"].includes(w.tabla)));
});

test("puertas de comida y sorpresa: informativas en B2.1, sin ítems", async () => {
  const { base, enviar } = crear();
  const f = await enviar({ puerta: "food" });
  const d = await enviar({ puerta: "discovery" });
  assert.deepEqual([f.cuerpo.resultado, f.cuerpo.puerta, f.cuerpo.texto], ["informa_estado", "food", TEXTOS.comidaNoDisponible]);
  assert.deepEqual([d.cuerpo.resultado, d.cuerpo.puerta, d.cuerpo.texto], ["informa_estado", "discovery", TEXTOS.descubrirNoDisponible]);
  assert.equal(base.tablas.recommendation_items.length, 0);
  assert.deepEqual(base.tablas.recommendation_sessions.map((s) => s.mode).sort(), ["discovery", "food"]);
});

test("viewer: «Elegir de mi cava» responde 200 informativo, sin leer su biblioteca ni recibir ítems", async () => {
  const { base, enviar } = crear({ rol: "viewer", vinos: VINOS });
  base.fallar("wines:select"); // si se intentara leer la biblioteca, fallaría
  const r = await enviar({ puerta: "cellar" });
  assert.equal(r.codigo, 200);
  assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.texto, r.cuerpo.recomendaciones], ["ok", "informa_estado", TEXTOS.sinCava, []]);
  assert.equal(base.tablas.recommendation_items.length, 0);
  assert.equal(base.tablas.recommendation_turns.length, 2);
});

test("viewer: las acciones estructuradas siguen respondiendo 403 sin_cava", async () => {
  const base = crearBase({ rol: "viewer", vinos: [] });
  const res = resFalsa();
  await crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente })({ method: "POST", headers: AUTH, body: { modo: "cellar" } }, res);
  assert.deepEqual([res.codigo, res.cuerpo.codigo], [403, "sin_cava"]);
});

test("QT-16: si falla la lectura de la cava, estado error (no «cava vacía»), sin recomendaciones, y queda registrado", async () => {
  const { base, enviar } = crear();
  base.fallar("wines:select");
  const r = await enviar({ puerta: "cellar" });
  assert.equal(r.codigo, 200);
  assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.recomendaciones], ["error", "error", []]);
  assert.doesNotMatch(r.cuerpo.texto, /no ten[eé]s vinos|vac[ií]a/i);
  assert.deepEqual(verificarInvariantes(r.cuerpo, { perfil: { vinos: [], lecturaFalla: true } }), []);
  const t = turnosDe(base, r.cuerpo.sesionId);
  assert.deepEqual([t[1].status, t[1].error_code], ["error", "contexto_no_disponible"]);
});

test("cava vacía y sin stock: sin_candidatos informativo, sin ítems", async () => {
  for (const [vinos, motivo] of [[[], "biblioteca_vacia"], [[{ id: v(9), nombre: "PRUEBA sin stock", stock: 0 }], "sin_stock"]]) {
    const { base, enviar } = crear({ vinos });
    const r = await enviar({ puerta: "cellar" });
    assert.deepEqual([r.cuerpo.estado, r.cuerpo.resultado, r.cuerpo.texto], ["sin_candidatos", "informa_estado", TEXTOS.sinCandidatos[motivo]]);
    assert.equal(base.tablas.recommendation_items.length, 0);
  }
});

// --- sesión: pertenencia, estado e inactividad -----------------------------------------

test("sesión inexistente → 404; cerrada → 409; de la versión estructurada → 409 incompatible; sin escrituras", async () => {
  const { base, enviar } = crear();
  const a = await enviar({ puerta: "cellar" });
  const escrituras = base.escrituras.length;
  assert.deepEqual([(await enviar({ sesionId: v(99), puerta: "cellar" })).cuerpo.codigo], ["sesion_no_encontrada"]);
  base.tablas.recommendation_sessions[0].status = "completed";
  const cerrada = await enviar({ sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.deepEqual([cerrada.codigo, cerrada.cuerpo.codigo], [409, "sesion_inactiva"]);
  base.tablas.recommendation_sessions.push({ id: v(50), user_id: USUARIO, mode: "cellar", status: "active", context: { entrada: "elegir_de_mi_cava", revision: 1, tanda: 1 } });
  const vieja = await enviar({ sesionId: v(50), puerta: "cellar" });
  assert.deepEqual([vieja.codigo, vieja.cuerpo.codigo], [409, "sesion_incompatible"]);
  assert.equal(base.escrituras.length, escrituras);
});

test("inactividad: más de 2 horas desde el último turno → 409 sesion_inactiva, sin escrituras", async () => {
  let reloj = Date.now();
  const { base, enviar } = crear(undefined, { ahora: () => reloj });
  const a = await enviar({ puerta: "cellar" });
  reloj += INACTIVIDAD_MS + 1000;
  const escrituras = base.escrituras.length;
  const r = await enviar({ sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.deepEqual([r.codigo, r.cuerpo.codigo], [409, "sesion_inactiva"]);
  assert.equal(base.escrituras.length, escrituras);
});

// --- concurrencia y fallas: todo o nada ---------------------------------------------------

test("dos turnos simultáneos en la misma conversación: uno 200, el otro 409 turno_en_curso; exactamente 2 filas más", async () => {
  const { base, enviar } = crear();
  const a = await enviar({ puerta: "cellar" });
  const antes = base.tablas.recommendation_turns.length;
  base.barreraRpc(2);
  const [x, y] = await Promise.all([
    enviar({ sesionId: a.cuerpo.sesionId, puerta: "cellar" }),
    enviar({ sesionId: a.cuerpo.sesionId, texto: "otro" }),
  ]);
  assert.deepEqual([x.codigo, y.codigo].sort(), [200, 409]);
  assert.equal([x, y].find((r) => r.codigo === 409).cuerpo.codigo, "turno_en_curso");
  assert.equal(base.tablas.recommendation_turns.length, antes + 2);
  assert.deepEqual(turnosDe(base, a.cuerpo.sesionId).map((t) => t.turn_no), [1, 2, 3, 4]);
  assert.equal(base.tablas.recommendation_sessions[0].context.revision, 2);
});

test("ráfaga de 20 turnos simultáneos: numeración correlativa, roles alternados, revisión = turnos confirmados", async () => {
  const { base, enviar } = crear();
  const a = await enviar({ puerta: "cellar" });
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => enviar({ sesionId: a.cuerpo.sesionId, ...(i % 2 ? { texto: `msj ${i}` } : { puerta: "cellar" }) })));
  const ok = rs.filter((r) => r.codigo === 200).length;
  assert.ok(ok >= 1);
  assert.ok(rs.every((r) => r.codigo === 200 || r.cuerpo.codigo === "turno_en_curso"));
  const t = turnosDe(base, a.cuerpo.sesionId);
  assert.deepEqual(t.map((x) => x.turn_no), Array.from({ length: 2 * (ok + 1) }, (_, i) => i + 1));
  assert.ok(t.every((x, i) => x.role === (i % 2 ? "assistant" : "user")));
  assert.equal(base.tablas.recommendation_sessions[0].context.revision, ok + 1);
});

test("falla al confirmar: 503 persistencia_error y ninguna fila nueva", async () => {
  const { base, enviar } = crear();
  base.fallar("rpc:qt_registrar_turno");
  const r = await enviar({ puerta: "cellar" });
  assert.deepEqual([r.codigo, r.cuerpo.codigo], [503, "persistencia_error"]);
  assert.deepEqual([base.tablas.recommendation_sessions.length, base.tablas.recommendation_turns.length, base.tablas.recommendation_items.length], [0, 0, 0]);
});

test("falla del motor: 502 y ninguna fila (no se registra un intercambio incompleto)", async () => {
  const { base, enviar } = crear(undefined, { motor: () => { throw new Error("motor caído"); } });
  const r = await enviar({ puerta: "cellar" });
  assert.deepEqual([r.codigo, r.cuerpo.codigo], [502, "motor_error"]);
  assert.equal(base.escrituras.length, 0);
});

test("la función solo la ejecuta service_role: el cliente del usuario recibe 42501", async () => {
  const base = crearBase({ vinos: VINOS });
  const cliente = base.crearCliente(ENTORNO.VITE_SUPABASE_URL, ENTORNO.VITE_SUPABASE_ANON_KEY);
  const { error } = await cliente.rpc("qt_registrar_turno", { p: {} });
  assert.equal(error.code, "42501");
});
