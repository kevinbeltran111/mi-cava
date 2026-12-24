// 7.4-B2.2: lógica de la conversación «¿Qué tomo?» (src/que-tomo/conversacion.js),
// lectura del historial (conversacionDatos.js) y cliente del turno (api.js),
// con el handler REAL sobre el doble de Supabase en memoria. La lectura con
// RLS real (PostgREST) está en conversacion.integracion.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VIGENCIA_MS, AVISO_VIGENCIA, SUGERENCIAS, estaVigente, msHastaVencer, tituloDeConversacion, fechaLegible,
  resumirConversaciones, mensajesDesdeBase, mensajesDesdeSalida, clasificarRespuesta, mensajeDeFalla,
  RESULTADO_ENVIO, envioGuardado, conversacionCreadaPorEnvio, estadoActualDeVino, sugerenciasDisponibles,
  escrituraLibreHabilitada, AVISO_ESCRITURA,
} from "../../src/que-tomo/conversacion.js";
import { leerHistorial, leerConversacion } from "../../src/que-tomo/conversacionDatos.js";
import { enviarTurno } from "../../src/que-tomo/api.js";
import { INACTIVIDAD_MS } from "../../api/_que-tomo/turno.js";
import { crearHandler } from "../../api/que-tomo.js";
import { crearBase, ENTORNO, USUARIO } from "./supabase_en_memoria.mjs";

const v = (n) => `c7422000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const VINOS = [
  { id: v(1), nombre: "PRUEBA Malbec Reserva", bodega: "Bodega Norte", varietal: "Malbec", stock: 2, favorito: true, puntuaciones: [4.5, 5] },
  { id: v(2), nombre: "PRUEBA Pinot Noir", varietal: "Pinot Noir", stock: 1, puntuaciones: [4] },
  { id: v(4), nombre: "PRUEBA Chardonnay", varietal: "Chardonnay", stock: 2, puntuaciones: [3.5] },
];

function crear(escenario = { vinos: VINOS }) {
  const base = crearBase(escenario);
  const handler = crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente });
  const turno = async (body) => {
    const res = { codigo: null, cuerpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
    await handler({ method: "POST", headers: { authorization: "Bearer token-bueno" }, body: { accion: "turno", ...body } }, res);
    return { status: res.codigo, cuerpo: res.cuerpo };
  };
  // Cliente con el token del usuario (RLS emulada del doble).
  const cliente = base.crearCliente(ENTORNO.VITE_SUPABASE_URL, ENTORNO.VITE_SUPABASE_ANON_KEY);
  return { base, turno, cliente };
}

// --- vigencia, título y fecha ---------------------------------------------------------

test("vigencia: la misma regla de 2 horas que el servidor", () => {
  assert.equal(VIGENCIA_MS, INACTIVIDAD_MS);
  const t0 = Date.parse("2026-12-13T12:00:00Z");
  assert.equal(estaVigente(null, t0), true, "conversación nueva sin guardar");
  assert.equal(estaVigente("2026-12-13T10:00:00Z", t0), true, "justo 2 horas");
  assert.equal(estaVigente("2026-12-13T09:59:59Z", t0), false);
  assert.equal(estaVigente("no es fecha", t0), false);
  assert.equal(msHastaVencer("2026-12-13T11:30:00Z", t0), 90 * 60 * 1000);
  assert.equal(msHastaVencer("2026-12-13T09:00:00Z", t0), 0);
  assert.equal(msHastaVencer(null, t0), null);
  assert.equal(AVISO_VIGENCIA, "La conversación se cierra tras 2 horas sin actividad. Podés consultarla desde el historial.");
});

test("sugerencias: solo capacidades disponibles (la cava)", () => {
  assert.deepEqual(SUGERENCIAS.map((s) => s.puerta), ["cellar"]);
});

test("sugerencia inicial: hasta la primera recomendación; vuelve en una conversación nueva", () => {
  const conRecs = (n) => ({ rol: "asistente", texto: "x", recomendaciones: Array.from({ length: n }, (_, i) => ({ itemId: `i${i}` })) });
  assert.deepEqual(sugerenciasDisponibles([]).map((s) => s.puerta), ["cellar"], "conversación nueva");
  assert.deepEqual(sugerenciasDisponibles([{ rol: "usuario", texto: "hola" }, conRecs(0)]).map((s) => s.puerta), ["cellar"], "texto sin recomendación");
  assert.deepEqual(sugerenciasDisponibles([{ rol: "usuario", etiqueta: "Elegir de mi cava" }, conRecs(0)]).map((s) => s.puerta), ["cellar"], "se usó sin recomendaciones (cava sin botellas)");
  assert.deepEqual(sugerenciasDisponibles([{ rol: "usuario" }, conRecs(3)]), [], "después de recomendar");
  assert.deepEqual(sugerenciasDisponibles([{ rol: "usuario" }, conRecs(1), { rol: "usuario", texto: "otra" }, conRecs(0)]), [], "no reaparece");
  // Recuperada desde la base con ítems: tampoco.
  const recuperada = mensajesDesdeBase(
    [{ id: "t1", turn_no: 1, role: "user", content: null, door: "cellar" }, { id: "t2", turn_no: 2, role: "assistant", content: "Intro", door: "cellar", batch_no: 1, status: "ok" }],
    [{ id: "i1", batch_no: 1, position: 1, wine_id: "w", wine_identity: { nombre: "A" }, signals: {}, grounding: { explicacion: "E" } }],
  );
  assert.deepEqual(sugerenciasDisponibles(recuperada), []);
});

test("título: primer mensaje escrito o la sugerencia usada, recortado sin cortar palabras", () => {
  assert.equal(tituloDeConversacion({ content: "  ¿Qué abro   hoy?  ", door: "open" }), "¿Qué abro hoy?");
  assert.equal(tituloDeConversacion({ content: null, door: "cellar" }), "Elegir de mi cava");
  assert.equal(tituloDeConversacion(null), "Conversación");
  const largo = "Esta noche vienen amigos a cenar y quiero algo especial que no sea muy pesado para acompañar";
  const t = tituloDeConversacion({ content: largo });
  assert.ok(t.endsWith("…") && t.length <= 61 && largo.startsWith(t.slice(0, -1)));
  assert.ok(!/\s…$/.test(t));
});

test("fecha legible: hoy, ayer y fechas anteriores en es-AR", () => {
  const ahora = new Date(2026, 11, 13, 15, 0).getTime();
  assert.equal(fechaLegible(new Date(2026, 11, 13, 9, 5).toISOString(), ahora), "Hoy, 09:05");
  assert.equal(fechaLegible(new Date(2026, 11, 12, 21, 30).toISOString(), ahora), "Ayer, 21:30");
  assert.match(fechaLegible(new Date(2026, 11, 1, 18, 40).toISOString(), ahora), /^1 .*dic.*, 18:40$/);
  assert.match(fechaLegible(new Date(2025, 0, 2, 8, 0).toISOString(), ahora), /2025/);
  assert.equal(fechaLegible("x", ahora), "");
});

test("historial: orden por actividad reciente, vigencia y sin sesiones vacías", () => {
  const ahora = Date.parse("2026-12-13T15:00:00Z");
  const sesiones = [
    { id: "a", status: "active", started_at: "2026-12-13T08:00:00Z" },
    { id: "b", status: "active", started_at: "2026-12-13T14:00:00Z" },
    { id: "c", status: "active", started_at: "2026-12-13T07:00:00Z" },
    { id: "d", status: "active", started_at: "2026-12-13T14:30:00Z" },
    { id: "e", status: "completed", started_at: "2026-12-13T14:40:00Z" },
  ];
  const turnos = [
    { session_id: "a", turn_no: 1, role: "user", content: null, door: "cellar", created_at: "2026-12-13T08:00:00Z" },
    { session_id: "a", turn_no: 4, role: "assistant", content: "x", door: "cellar", created_at: "2026-12-13T14:50:00Z" },
    { session_id: "b", turn_no: 1, role: "user", content: "¿Qué abro?", door: "open", created_at: "2026-12-13T14:00:00Z" },
    { session_id: "b", turn_no: 2, role: "assistant", content: "y", door: "open", created_at: "2026-12-13T14:00:01Z" },
    { session_id: "c", turn_no: 1, role: "user", content: "vieja", door: "open", created_at: "2026-12-13T07:00:00Z" },
    { session_id: "e", turn_no: 1, role: "user", content: "cerrada", door: "open", created_at: "2026-12-13T14:40:00Z" },
  ];
  const r = resumirConversaciones(sesiones, turnos, ahora);
  assert.deepEqual(r.map((x) => [x.id, x.titulo, x.vigente]), [
    ["a", "Elegir de mi cava", true],
    ["e", "cerrada", false],
    ["b", "¿Qué abro?", true],
    ["c", "vieja", false],
  ]);
  assert.equal(r[0].ultimaActividad, "2026-12-13T14:50:00Z");
});

// --- mensajes ------------------------------------------------------------------------

test("mensajes desde la base: turnos en orden y tarjetas asociadas por tanda", () => {
  const turnos = [
    { id: "t3", turn_no: 3, role: "user", content: "otra", door: "open", batch_no: null, status: "ok" },
    { id: "t1", turn_no: 1, role: "user", content: null, door: "cellar", batch_no: null, status: "ok" },
    { id: "t2", turn_no: 2, role: "assistant", content: "Intro", door: "cellar", batch_no: 1, status: "ok" },
    { id: "t4", turn_no: 4, role: "assistant", content: "No entiendo todavía", door: "open", batch_no: null, status: "degraded" },
  ];
  const items = [
    { id: "i2", batch_no: 1, position: 2, wine_id: "w2", wine_identity: { nombre: "B" }, signals: { exploracion: true }, grounding: { explicacion: "Para explorar." } },
    { id: "i1", batch_no: 1, position: 1, wine_id: "w1", wine_identity: { nombre: "A" }, signals: {}, grounding: { explicacion: "Es tu favorito." } },
  ];
  const m = mensajesDesdeBase(turnos, items);
  assert.deepEqual(m.map((x) => x.id), ["t1", "t2", "t3", "t4"]);
  assert.deepEqual([m[0].rol, m[0].texto, m[0].etiqueta], ["usuario", null, "Elegir de mi cava"]);
  assert.deepEqual(m[1].recomendaciones.map((r) => [r.itemId, r.rol, r.explicacion, r.exploracion]), [
    ["i1", "principal", "Es tu favorito.", false], ["i2", "alternativa", "Para explorar.", true],
  ]);
  assert.deepEqual([m[3].estado, m[3].recomendaciones], ["degradado", []]);
});

test("mensajes desde la respuesta en vivo: sin repetir el aviso sin_ia", () => {
  const [u, a] = mensajesDesdeSalida({ texto: null, puerta: "cellar" }, {
    sesionId: "s", turno: 2, estado: "ok", texto: "Intro",
    recomendaciones: [{ itemId: "i1", posicion: 1, rol: "principal", wineId: "w1", vino: { nombre: "A" }, explicacion: "E", exploracion: false }],
    avisos: [{ codigo: "sin_ia", texto: "x" }, { codigo: "sin_evaluacion", texto: "y" }],
  });
  assert.deepEqual([u.rol, u.etiqueta, a.rol, a.texto, a.enVivo], ["usuario", "Elegir de mi cava", "asistente", "Intro", true]);
  assert.deepEqual(a.avisos.map((x) => x.codigo), ["sin_evaluacion"]);
  assert.equal(a.recomendaciones[0].explicacion, "E");
});

// --- envío y reintentos ------------------------------------------------------------------

test("clasificación de respuestas: qué se puede reenviar y qué hay que comprobar", () => {
  const c = (status, cuerpo) => clasificarRespuesta({ status, cuerpo });
  assert.equal(c(200, { version: "turno-1", sesionId: "s" }), RESULTADO_ENVIO.OK);
  assert.equal(c(0, null), RESULTADO_ENVIO.INCIERTO, "red caída");
  assert.equal(c(504, null), RESULTADO_ENVIO.INCIERTO, "tiempo agotado de la plataforma, sin cuerpo propio");
  assert.equal(c(200, { algo: 1 }), RESULTADO_ENVIO.INCIERTO, "200 ilegible");
  assert.equal(c(409, { codigo: "turno_en_curso" }), RESULTADO_ENVIO.EN_CURSO);
  for (const codigo of ["sesion_inactiva", "sesion_no_encontrada", "sesion_incompatible"]) assert.equal(c(409, { codigo }), RESULTADO_ENVIO.VENCIDA);
  assert.equal(c(400, { codigo: "texto_demasiado_largo", error: "x" }), RESULTADO_ENVIO.INVALIDO);
  for (const [s, codigo] of [[503, "persistencia_error"], [503, "sesion_no_disponible"], [502, "motor_invalido"], [504, "motor_tiempo_agotado"], [500, "seleccion_error"], [401, "no_autenticado"]]) {
    assert.equal(c(s, { codigo }), RESULTADO_ENVIO.NO_GUARDADO, codigo);
  }
  assert.match(mensajeDeFalla(RESULTADO_ENVIO.NO_GUARDADO, { error: "No se pudo guardar la conversación. Probá de nuevo." }), /no se guardó/i);
  assert.match(mensajeDeFalla(RESULTADO_ENVIO.INCIERTO), /comprobamos/i);
});

test("envío guardado: compara los mensajes del usuario antes y después", () => {
  const t = (n, content, door = "open") => ({ role: "user", turn_no: n, content, door });
  assert.equal(envioGuardado({ turnosUsuarioAntes: 1, turnosDespues: [t(1, "hola"), t(3, "¿qué abro?")], envio: { texto: "¿qué abro?" } }), true);
  assert.equal(envioGuardado({ turnosUsuarioAntes: 1, turnosDespues: [t(1, "hola")], envio: { texto: "¿qué abro?" } }), false);
  assert.equal(envioGuardado({ turnosUsuarioAntes: 1, turnosDespues: [t(1, "hola"), t(3, "otra cosa")], envio: { texto: "¿qué abro?" } }), false);
  assert.equal(envioGuardado({ turnosUsuarioAntes: 0, turnosDespues: [t(1, null, "cellar")], envio: { puerta: "cellar" } }), true);
  const conv = [{ id: "nueva", inicio: "2026-12-13T12:00:05Z" }, { id: "vieja", inicio: "2026-12-13T08:00:00Z" }];
  const prim = [{ session_id: "nueva", turn_no: 1, content: "¿qué abro?" }, { session_id: "vieja", turn_no: 1, content: "¿qué abro?" }];
  const desde = Date.parse("2026-12-13T12:00:00Z");
  assert.equal(conversacionCreadaPorEnvio({ idsPrevios: ["vieja"], conversaciones: conv, primerosTurnos: prim, envio: { texto: "¿qué abro?" }, desde }), "nueva");
  assert.equal(conversacionCreadaPorEnvio({ idsPrevios: ["vieja", "nueva"], conversaciones: conv, primerosTurnos: prim, envio: { texto: "¿qué abro?" }, desde }), null);
});

test("estado actual del vino: stock de hoy, o que ya no está en la cava", () => {
  const m = new Map([["w1", { stock: 0, foto: "f.jpg" }]]);
  assert.deepEqual(estadoActualDeVino("w1", m), { existe: true, stock: 0, foto: "f.jpg" });
  assert.deepEqual(estadoActualDeVino("w9", m), { existe: false, stock: null });
});

test("cliente del turno: cuerpo mínimo según lo que se envía", async () => {
  const llamadas = [];
  const fetchImpl = async (url, init) => { llamadas.push([url, JSON.parse(init.body), init.headers.Authorization]); return { status: 200, json: async () => ({ ok: true }) }; };
  await enviarTurno("tok", { puerta: "cellar" }, { fetchImpl });
  await enviarTurno("tok", { sesionId: "s1", texto: "¿qué abro?" }, { fetchImpl });
  assert.deepEqual(llamadas, [
    ["/api/que-tomo", { accion: "turno", puerta: "cellar" }, "Bearer tok"],
    ["/api/que-tomo", { accion: "turno", sesionId: "s1", texto: "¿qué abro?" }, "Bearer tok"],
  ]);
  const caida = await enviarTurno("tok", { texto: "x" }, { fetchImpl: async () => { throw new Error("red"); } });
  assert.deepEqual(caida, { status: 0, cuerpo: null });
});

// --- recorrido: enviar, leer y reconstruir (doble en memoria) ------------------------------

test("persistencia y reconstrucción: el historial muestra lo mismo que se vio en vivo", async () => {
  const { turno, cliente } = crear();
  const r1 = await turno({ puerta: "cellar" });
  assert.equal(r1.status, 200);
  const r2 = await turno({ sesionId: r1.cuerpo.sesionId, texto: "¿y algo más liviano?" });
  assert.equal(r2.status, 200);

  const h = await leerHistorial(cliente, USUARIO);
  assert.equal(h.ok, true);
  const lista = resumirConversaciones(h.sesiones, h.turnos);
  assert.deepEqual(lista.map((x) => [x.id, x.titulo, x.vigente]), [[r1.cuerpo.sesionId, "Elegir de mi cava", true]]);

  const c = await leerConversacion(cliente, USUARIO, r1.cuerpo.sesionId);
  assert.equal(c.ok, true);
  const m = mensajesDesdeBase(c.turnos, c.items);
  assert.deepEqual(m.map((x) => x.rol), ["usuario", "asistente", "usuario", "asistente"]);
  const [, vivo] = mensajesDesdeSalida({ puerta: "cellar" }, r1.cuerpo);
  assert.deepEqual(m[1].texto, vivo.texto);
  assert.deepEqual(m[1].recomendaciones.map((x) => [x.itemId, x.wineId, x.rol, x.explicacion]),
    vivo.recomendaciones.map((x) => [x.itemId, x.wineId, x.rol, x.explicacion]));
  assert.equal(m[2].texto, "¿y algo más liviano?");
  assert.equal(m[3].estado, "degradado");
});

test("historial: excluye conversaciones de otros usuarios y consultas de la versión anterior", async () => {
  const { base, turno, cliente } = crear();
  const r = await turno({ puerta: "cellar" });
  const ajena = "c7422000-0000-0000-0000-0000000000aa";
  base.tablas.recommendation_sessions.push(
    { id: ajena, user_id: "00000000-0000-0000-0000-0000000000ff", mode: "open", status: "active", context: { entrada: "que_tomo", version_contexto: 2 }, started_at: new Date().toISOString() },
    { id: "c7422000-0000-0000-0000-0000000000bb", user_id: USUARIO, mode: "cellar", status: "active", context: { entrada: "elegir_de_mi_cava", tanda: 1 }, started_at: new Date().toISOString() },
  );
  base.tablas.recommendation_turns.push({ id: "x", session_id: ajena, turn_no: 1, role: "user", content: "ajeno", door: "open", created_at: new Date().toISOString() });
  const h = await leerHistorial(cliente, USUARIO);
  assert.deepEqual(h.sesiones.map((s) => s.id), [r.cuerpo.sesionId]);
  assert.ok(!h.turnos.some((t) => t.session_id === ajena));
  assert.deepEqual(await leerConversacion(cliente, USUARIO, ajena), { ok: true, sesion: null });
});

test("lectura con error: se informa como error, nunca como historial vacío", async () => {
  const { base, turno, cliente } = crear();
  const r = await turno({ puerta: "cellar" });
  base.fallar("recommendation_turns:select");
  assert.deepEqual(await leerHistorial(cliente, USUARIO), { ok: false });
  assert.deepEqual(await leerConversacion(cliente, USUARIO, r.cuerpo.sesionId), { ok: false });
});

test("reintento seguro: respuesta perdida → se comprueba en la base y no se reenvía (sin duplicados)", async () => {
  const { base, turno, cliente } = crear();
  const r1 = await turno({ puerta: "cellar" });
  const sid = r1.cuerpo.sesionId;
  const antes = await leerConversacion(cliente, USUARIO, sid);
  const usuarioAntes = antes.turnos.filter((t) => t.role === "user").length;
  const envio = { sesionId: sid, texto: "¿Qué abro hoy?" };
  await turno(envio); // el servidor lo guardó, pero la respuesta "se perdió"
  const respuestaPerdida = { status: 0, cuerpo: null };
  assert.equal(clasificarRespuesta(respuestaPerdida), RESULTADO_ENVIO.INCIERTO);
  const despues = await leerConversacion(cliente, USUARIO, sid);
  assert.equal(envioGuardado({ turnosUsuarioAntes: usuarioAntes, turnosDespues: despues.turnos, envio }), true, "ya estaba guardado: no se reenvía");
  assert.equal(base.tablas.recommendation_turns.filter((t) => t.session_id === sid && t.role === "user").length, 2);
});

test("reintento seguro: falla de persistencia → no se guardó nada y reenviar no duplica", async () => {
  const { base, turno } = crear();
  const r1 = await turno({ puerta: "cellar" });
  const sid = r1.cuerpo.sesionId;
  const filas = () => base.tablas.recommendation_turns.length + base.tablas.recommendation_items.length;
  const n = filas();
  base.fallar("rpc:qt_registrar_turno");
  const r2 = await turno({ sesionId: sid, texto: "otra" });
  assert.equal(clasificarRespuesta(r2), RESULTADO_ENVIO.NO_GUARDADO);
  assert.equal(filas(), n, "nada escrito");
  base.reparar?.("rpc:qt_registrar_turno");
});

test("vencimiento: la conversación vencida se consulta pero no se continúa", async () => {
  const { base, turno, cliente } = crear();
  const r1 = await turno({ puerta: "cellar" });
  const sid = r1.cuerpo.sesionId;
  const viejo = new Date(Date.now() - VIGENCIA_MS - 60_000).toISOString();
  for (const t of base.tablas.recommendation_turns) t.created_at = viejo;
  const h = await leerHistorial(cliente, USUARIO);
  assert.deepEqual(resumirConversaciones(h.sesiones, h.turnos).map((x) => x.vigente), [false]);
  const c = await leerConversacion(cliente, USUARIO, sid);
  assert.equal(mensajesDesdeBase(c.turnos, c.items).length, 2, "se puede consultar");
  const r2 = await turno({ sesionId: sid, puerta: "cellar" });
  assert.equal(clasificarRespuesta(r2), RESULTADO_ENVIO.VENCIDA);
});

// Publicación inicial sin IA -------------------------------------------------------
test("escritura libre: oculta por defecto; solo la habilita el valor exacto «true»", () => {
  for (const valor of [undefined, null, "", "false", "0", "1", "TRUE", " true", "si", true]) assert.equal(escrituraLibreHabilitada(valor), false, String(valor));
  assert.equal(escrituraLibreHabilitada("true"), true);
  assert.equal(AVISO_ESCRITURA, "Próximamente podrás conversar sobre vinos");
});
