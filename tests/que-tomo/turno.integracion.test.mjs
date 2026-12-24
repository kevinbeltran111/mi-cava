// =============================================================================
// Integración 7.4-B2.1: acción «turno» con supabase-js, PostgREST y
// PostgreSQL LOCALES (RLS real) y la función qt_registrar_turno real.
// Lo lanza supabase/tests/run_que_tomo_integracion.sh DESPUÉS de las otras
// integraciones (--test-concurrency=1), con usuarios propios: no comparte
// datos con ellas. Sin IT_REST_URL / IT_JWT_SECRET / IT_DB se omite.
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { crearHandler } from "../../api/que-tomo.js";
import { verificarInvariantes } from "./conversacion/invariantes.mjs";
import { crearRespondedorIA } from "../../api/_que-tomo/preguntas.js";
import { crearClienteIA } from "../../api/_ia/cliente.js";
import { ENTORNO_HABILITADO, crearDobleProveedor, respuestaTexto } from "./ia/doble_proveedor.mjs";
import { general, GUARDA } from "./preguntas_dobles.mjs";

const REST = process.env.IT_REST_URL;
const SECRET = process.env.IT_JWT_SECRET;
const DB = process.env.IT_DB;
const skip = !REST || !SECRET || !DB ? "sin IT_REST_URL / IT_JWT_SECRET / IT_DB (usar run_que_tomo_integracion.sh)" : false;

// Usuarios y vinos propios de este archivo (no están en seed.sql).
const ED = "00000000-0000-0000-0000-00000000b2e1"; // editor con cava
const OT = "00000000-0000-0000-0000-00000000b2e2"; // otro editor
const VW = "00000000-0000-0000-0000-00000000b2e3"; // viewer
const W = {
  malbec: "b2100000-0000-0000-0000-000000000001",
  pinot: "b2100000-0000-0000-0000-000000000002",
  sinStock: "b2100000-0000-0000-0000-000000000003",
  ajeno: "b2100000-0000-0000-0000-000000000009",
};
const PERFIL = {
  vinos: [
    { id: W.malbec, stock: 2, favorito: true, puntuaciones: [5] },
    { id: W.pinot, stock: 1, favorito: false, puntuaciones: [] },
    { id: W.sinStock, stock: 0, favorito: false, puntuaciones: [] },
  ],
};

// --- JWT HS256 de prueba y gateway local (igual que que_tomo.integracion) ---------
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function firmar(payload) {
  const h = b64url({ alg: "HS256", typ: "JWT" });
  const p = b64url({ exp: Math.floor(Date.now() / 1000) + 3600, ...payload });
  const s = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}
const tokenDe = (uid) => firmar({ role: "authenticated", sub: uid, aud: "authenticated" });
const ANON = () => firmar({ role: "anon" });
const SERVICE = () => firmar({ role: "service_role" });
function verificar(token) {
  try {
    const [h, p, s] = String(token).split(".");
    const esperada = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
    if (!s || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(esperada))) return null;
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    if (!payload.exp || payload.exp * 1000 < Date.now() || payload.role !== "authenticated" || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

let server;
let URL_SB;
const sql = (q) => execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", "-d", DB, "-c", q], { encoding: "utf8" }).trim();

before(async () => {
  if (skip) return;
  sql(`
    insert into auth.users (id, email) values ('${ED}', 'b21-ed@prueba.local'), ('${OT}', 'b21-ot@prueba.local'), ('${VW}', 'b21-vw@prueba.local');
    insert into public.profiles (id, nombre, role) values ('${ED}', 'B21 editor', 'editor'), ('${OT}', 'B21 otro', 'editor'), ('${VW}', 'B21 viewer', 'viewer');
    insert into public.wines (id, nombre, varietal, user_id, created_at) values
      ('${W.malbec}', 'PRUEBA B21 Malbec', 'Malbec', '${ED}', '2026-11-01T00:00:00Z'),
      ('${W.pinot}', 'PRUEBA B21 Pinot', 'Pinot Noir', '${ED}', '2026-11-02T00:00:00Z'),
      ('${W.sinStock}', 'PRUEBA B21 Sin stock', 'Merlot', '${ED}', '2026-11-03T00:00:00Z'),
      ('${W.ajeno}', 'PRUEBA B21 Ajeno', 'Syrah', '${OT}', '2026-11-04T00:00:00Z');
    insert into public.wine_privado (wine_id, user_id, stock, favorito) values
      ('${W.malbec}', '${ED}', 2, true), ('${W.pinot}', '${ED}', 1, false), ('${W.sinStock}', '${ED}', 0, false), ('${W.ajeno}', '${OT}', 3, false);
    insert into public.consumos (id, wine_id, user_id, fecha, puntuacion) values
      ('b2100000-0000-0000-0000-0000000000c1', '${W.malbec}', '${ED}', '2026-11-05T21:00:00Z', 5);
  `);
  server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    if (req.url.startsWith("/auth/v1/user")) {
      const p = verificar(String(req.headers.authorization || "").replace(/^Bearer /, ""));
      res.writeHead(p ? 200 : 401, { "content-type": "application/json" });
      return res.end(JSON.stringify(p ? { id: p.sub, aud: "authenticated", role: "authenticated" } : { msg: "invalid JWT" }));
    }
    if (!req.url.startsWith("/rest/v1")) { res.writeHead(404); return res.end(); }
    const headers = { ...req.headers };
    delete headers.host;
    delete headers["content-length"];
    const r = await fetch(REST + req.url.slice("/rest/v1".length), { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
    const out = {};
    r.headers.forEach((v, k) => { if (k !== "content-encoding" && k !== "content-length") out[k] = v; });
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  URL_SB = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

const opciones = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const ENTORNO = () => ({ VITE_SUPABASE_URL: URL_SB, VITE_SUPABASE_ANON_KEY: ANON(), SUPABASE_SERVICE_ROLE_KEY: SERVICE() });

async function turno(uid, body, deps = {}) {
  const res = { codigo: null, cuerpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
  await crearHandler({ entorno: ENTORNO(), ...deps })({ method: "POST", headers: { authorization: `Bearer ${tokenDe(uid)}` }, body: { accion: "turno", ...body } }, res);
  return res;
}
const huella = (uid) => sql(`
  select (select count(*) from public.recommendation_sessions where user_id = '${uid}') || '/' ||
         (select count(*) from public.recommendation_turns t join public.recommendation_sessions s on s.id = t.session_id where s.user_id = '${uid}') || '/' ||
         (select count(*) from public.recommendation_items i join public.recommendation_sessions s on s.id = i.session_id where s.user_id = '${uid}')`);
const turnosDe = (sid) => sql(`select string_agg(turn_no || ':' || role, ',' order by turn_no) from public.recommendation_turns where session_id = '${sid}'`);
const datosPersonales = () => sql(`select md5(string_agg(t, '|' order by t)) from (
  select 'p:' || md5(string_agg(to_jsonb(p)::text, ',' order by wine_id)) as t from public.wine_privado p
  union all select 'c:' || md5(string_agg(to_jsonb(c)::text, ',' order by id)) from public.consumos c
  union all select 'k:' || md5(coalesce(string_agg(to_jsonb(k)::text, ',' order by id), '')) from public.user_knowledge k) s`);

test("chip de la cava: recomienda, SalidaTurno v1 válida y el intercambio queda registrado con la función real", { skip }, async () => {
  const antes = datosPersonales();
  const r = await turno(ED, { puerta: "cellar" });
  assert.equal(r.codigo, 200, JSON.stringify(r.cuerpo));
  assert.deepEqual([r.cuerpo.version, r.cuerpo.resultado, r.cuerpo.turno], ["turno-1", "recomienda", 2]);
  assert.equal(r.cuerpo.recomendaciones[0].wineId, W.malbec);
  assert.ok(!r.cuerpo.recomendaciones.some((x) => x.wineId === W.sinStock || x.wineId === W.ajeno));
  assert.deepEqual(verificarInvariantes(r.cuerpo, { perfil: PERFIL }), []);
  const sid = r.cuerpo.sesionId;
  assert.equal(turnosDe(sid), "1:user,2:assistant");
  assert.equal(sql(`select mode || '/' || (context->>'version_contexto') || '/' || (context->>'revision') || '/' || (context->>'tanda') from public.recommendation_sessions where id = '${sid}'`), "cellar/2/1/1");
  assert.equal(sql(`select string_agg(i.id::text, ',' order by position) from public.recommendation_items i where session_id = '${sid}'`),
    r.cuerpo.recomendaciones.map((x) => x.itemId).join(","));
  assert.equal(datosPersonales(), antes, "no cambian stock, consumos ni conocimiento");
});

test("texto sin IA: degradado, registrado sin interpretación; segundo turno con revisión 2", { skip }, async () => {
  const a = await turno(ED, { texto: "¿Qué abro hoy?" });
  assert.deepEqual([a.codigo, a.cuerpo.estado, a.cuerpo.resultado], [200, "degradado", "informa_estado"]);
  const b = await turno(ED, { sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.deepEqual([b.codigo, b.cuerpo.turno, b.cuerpo.estadoSesion.revision], [200, 4, 2]);
  assert.equal(turnosDe(a.cuerpo.sesionId), "1:user,2:assistant,3:user,4:assistant");
  assert.equal(sql(`select coalesce(interpretation::text, 'NULL') || '|' || content from public.recommendation_turns where session_id = '${a.cuerpo.sesionId}' and turn_no = 1`), "NULL|¿Qué abro hoy?");
  assert.equal(sql(`select mode from public.recommendation_sessions where id = '${a.cuerpo.sesionId}'`), "open");
});

test("dos turnos simultáneos: uno 200 y otro 409 turno_en_curso; quedan exactamente 2 filas más", { skip }, async () => {
  const a = await turno(ED, { puerta: "cellar" });
  const sid = a.cuerpo.sesionId;
  const antes = huella(ED);
  const rs = await Promise.all([turno(ED, { sesionId: sid, puerta: "cellar" }), turno(ED, { sesionId: sid, texto: "otro" })]);
  const ok = rs.filter((r) => r.codigo === 200).length;
  assert.ok(ok >= 1 && rs.every((r) => r.codigo === 200 || r.cuerpo.codigo === "turno_en_curso"), JSON.stringify(rs.map((r) => [r.codigo, r.cuerpo.codigo])));
  const [s0, t0] = antes.split("/").map(Number);
  const [s1, t1] = huella(ED).split("/").map(Number);
  assert.deepEqual([s1 - s0, t1 - t0], [0, 2 * ok]);
  assert.equal(Number(sql(`select context->>'revision' from public.recommendation_sessions where id = '${sid}'`)), 1 + ok);
});

test("ráfaga de 30 turnos simultáneos: numeración correlativa, roles alternados y revisión = turnos confirmados", { skip }, async () => {
  const a = await turno(ED, { puerta: "food" });
  const sid = a.cuerpo.sesionId;
  const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => turno(ED, { sesionId: sid, ...(i % 2 ? { texto: `m${i}` } : { puerta: "cellar" }) })));
  assert.ok(rs.every((r) => r.codigo === 200 || r.cuerpo.codigo === "turno_en_curso"), JSON.stringify(rs.map((r) => r.codigo)));
  const ok = rs.filter((r) => r.codigo === 200).length;
  const filas = sql(`select string_agg(turn_no || ':' || role, ',' order by turn_no) from public.recommendation_turns where session_id = '${sid}'`).split(",");
  assert.equal(filas.length, 2 * (ok + 1));
  assert.ok(filas.every((f, i) => f === `${i + 1}:${i % 2 ? "assistant" : "user"}`));
  assert.equal(Number(sql(`select context->>'revision' from public.recommendation_sessions where id = '${sid}'`)), ok + 1);
  // cada tanda tiene su respuesta: batch_no del asistente = tandas de ítems
  assert.equal(sql(`select count(distinct batch_no) from public.recommendation_items where session_id = '${sid}'`),
    sql(`select count(*) from public.recommendation_turns where session_id = '${sid}' and role = 'assistant' and batch_no is not null`));
});

test("viewer: «Elegir de mi cava» 200 informativo, sin ítems; las acciones estructuradas siguen en 403", { skip }, async () => {
  const r = await turno(VW, { puerta: "cellar" });
  assert.deepEqual([r.codigo, r.cuerpo.resultado, r.cuerpo.recomendaciones.length], [200, "informa_estado", 0]);
  assert.equal(huella(VW), "1/2/0");
  const res = { codigo: null, cuerpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
  await crearHandler({ entorno: ENTORNO() })({ method: "POST", headers: { authorization: `Bearer ${tokenDe(VW)}` }, body: { modo: "cellar" } }, res);
  assert.deepEqual([res.codigo, res.cuerpo.codigo], [403, "sin_cava"]);
});

test("todo o nada: si la base rechaza un ítem (vino ajeno), no queda ningún turno, ítem ni cambio de revisión", { skip }, async () => {
  const a = await turno(ED, { puerta: "cellar" });
  const sid = a.cuerpo.sesionId;
  const antes = huella(ED) + "|" + sql(`select context::text from public.recommendation_sessions where id = '${sid}'`);
  // Cliente de servicio alterado: simula un defecto del servidor que manda un vino ajeno.
  const crearCliente = (url, clave, op) => {
    const c = createClient(url, clave, op);
    const rpc = c.rpc.bind(c);
    c.rpc = (nombre, args) => rpc(nombre, { p: { ...args.p, items: [...(args.p.items || []), { position: 3, relationship: "owned", wine_id: W.ajeno, wine_identity: { nombre: "Ajeno" } }].slice(-3) } });
    return c;
  };
  const r = await turno(ED, { sesionId: sid, puerta: "cellar" }, { crearCliente });
  assert.deepEqual([r.codigo, r.cuerpo.codigo], [503, "persistencia_error"]);
  assert.equal(huella(ED) + "|" + sql(`select context::text from public.recommendation_sessions where id = '${sid}'`), antes);
});

test("seguridad: el usuario no puede llamar a qt_registrar_turno ni leer turnos ajenos", { skip }, async () => {
  const a = await turno(ED, { puerta: "cellar" });
  const propio = createClient(URL_SB, ANON(), { ...opciones, global: { headers: { Authorization: `Bearer ${tokenDe(ED)}` } } });
  const { error } = await propio.rpc("qt_registrar_turno", { p: {} });
  assert.ok(error, "debe fallar");
  assert.match(String(error.code), /42501|PGRST/);
  const otro = createClient(URL_SB, ANON(), { ...opciones, global: { headers: { Authorization: `Bearer ${tokenDe(OT)}` } } });
  const { data, error: e2 } = await otro.from("recommendation_turns").select("turn_no").eq("session_id", a.cuerpo.sesionId);
  assert.equal(e2, null);
  assert.deepEqual(data, []);
  const { data: mios } = await propio.from("recommendation_turns").select("turn_no").eq("session_id", a.cuerpo.sesionId);
  assert.equal(mios.length, 2);
});

test("sesión de otro usuario → 404 sin escrituras", { skip }, async () => {
  const a = await turno(ED, { puerta: "cellar" });
  const antes = huella(OT) + "|" + huella(ED);
  const r = await turno(OT, { sesionId: a.cuerpo.sesionId, puerta: "cellar" });
  assert.deepEqual([r.codigo, r.cuerpo.codigo], [404, "sesion_no_encontrada"]);
  assert.equal(huella(OT) + "|" + huella(ED), antes);
});

// --- 7.4-B2.3: evaluación del encaje con la función real y RLS real ------------------
const interpreteElegir = async () => ({ ok: true, valor: { version: 1, intenciones: ["elegir"], puerta: "cellar", requiereAclaracion: false } });
const RAZON = "Liviano y de buena acidez: encaja con un tinto fresco.";
// Elegibles de ED en orden de confianza: 1 = Malbec (favorito), 2 = Pinot.
const evaluadorFijoIT = (valor) => async () => ({ ok: true, valor });

test("B2.3 · encaje aplicado: el Pinot (menor confianza, encaje alto) es la principal; encaje, cobertura y razones persisten", { skip }, async () => {
  const r = await turno(ED, { texto: "Tengo ganas de un tinto fresco" }, {
    interprete: interpreteElegir, evaluador: evaluadorFijoIT({ v: 1, c: "presente", e: "BA", r: [[2, RAZON]] }),
  });
  assert.equal(r.codigo, 200, JSON.stringify(r.cuerpo));
  assert.deepEqual(r.cuerpo.recomendaciones.map((x) => x.wineId), [W.pinot]);
  assert.deepEqual(r.cuerpo.afirmaciones.filter((a) => a.categoria === "general").map((a) => [a.wineId, a.texto]), [[W.pinot, RAZON]]);
  assert.deepEqual(verificarInvariantes(r.cuerpo, { perfil: PERFIL }), []);
  const sid = r.cuerpo.sesionId;
  assert.equal(sql(`select (signals->'encaje')::text || '|' || (signals->'evaluacion'->'cobertura')::text || '|' || (grounding->'razones'->0->>'categoria') from public.recommendation_items where session_id = '${sid}'`),
    `{"nivel": "alto", "tentativa": false, "estadoRazon": "valida", "motivoTentativa": null}|{"elegibles": 2, "evaluados": 2}|general`);
  assert.equal(sql(`select status || '/' || coalesce(error_code, '-') || '/' || ai_calls from public.recommendation_turns where session_id = '${sid}' and role = 'assistant'`), "ok/-/0");
});

test("B2.3 · tentativa y degradación persisten: información insuficiente (1 ítem tentativo) y evaluación no disponible (turno degraded)", { skip }, async () => {
  const t = await turno(ED, { texto: "algo para una noche de lluvia" }, {
    interprete: interpreteElegir, evaluador: evaluadorFijoIT({ v: 1, c: "presente", e: "NN", r: [] }),
  });
  assert.equal(t.codigo, 200, JSON.stringify(t.cuerpo));
  assert.equal(sql(`select count(*) || '|' || string_agg((signals->'encaje'->>'tentativa') || ':' || (signals->'encaje'->>'motivoTentativa'), ',') from public.recommendation_items where session_id = '${t.cuerpo.sesionId}'`),
    "1|true:informacion_insuficiente");
  const d = await turno(ED, { texto: "un tinto fresco" }, { interprete: interpreteElegir });
  assert.equal(d.codigo, 200);
  assert.deepEqual(d.cuerpo.avisos.map((a) => a.codigo), ["evaluacion_no_disponible"]);
  assert.equal(sql(`select status || '/' || error_code from public.recommendation_turns where session_id = '${d.cuerpo.sesionId}' and role = 'assistant'`), "degraded/evaluacion_sin_ia");
  // el usuario lee su historial con RLS: la cobertura y el estado de la evaluación están en signals
  const cli = createClient(URL_SB, ANON(), { ...opciones, global: { headers: { Authorization: `Bearer ${tokenDe(ED)}` } } });
  const { data, error } = await cli.from("recommendation_items").select("signals").eq("session_id", d.cuerpo.sesionId);
  assert.equal(error, null);
  assert.ok(data.length > 0 && data.every((i) => i.signals.evaluacion.estado === "no_disponible"));
  // otro usuario no ve esos ítems
  const otro = createClient(URL_SB, ANON(), { ...opciones, global: { headers: { Authorization: `Bearer ${tokenDe(OT)}` } } });
  const ajenos = await otro.from("recommendation_items").select("id").eq("session_id", d.cuerpo.sesionId);
  assert.deepEqual(ajenos.data, []);
});

// --- 7.4-B2.4: preguntas con la función real y RLS real (proveedor simulado) ----------
const interpretePregunta = async () => ({ ok: true, valor: { version: 1, intenciones: ["aprender"], puerta: null, requiereAclaracion: false } });

test("B2.4 · pregunta y continuidad: persiste sin ítems, con uso de IA; el proveedor recibe el historial leído con RLS y ningún dato de la cava", { skip }, async () => {
  const doble = crearDobleProveedor([respuestaTexto(JSON.stringify(general(GUARDA))), respuestaTexto(JSON.stringify(general("En blancos, la acidez es la clave.")))]);
  const respondedor = crearRespondedorIA(crearClienteIA({ entorno: ENTORNO_HABILITADO, fetchImpl: doble.fetchImpl }));
  const deps = { interprete: interpretePregunta, respondedor };
  const a = await turno(ED, { texto: "¿Qué es un vino de guarda?" }, deps);
  assert.deepEqual([a.codigo, a.cuerpo.resultado, a.cuerpo.texto], [200, "responde", GUARDA], JSON.stringify(a.cuerpo));
  const sid = a.cuerpo.sesionId;
  const b = await turno(ED, { sesionId: sid, texto: "¿Y en blancos?" }, deps);
  assert.deepEqual([b.codigo, b.cuerpo.turno, b.cuerpo.resultado], [200, 4, "responde"]);
  assert.deepEqual(JSON.parse(doble.llamadas[1].cuerpo.messages[0].content).conversacion.map((m) => m.texto), ["¿Qué es un vino de guarda?", GUARDA]);
  assert.doesNotMatch(JSON.stringify(doble.llamadas), /b2100000|PRUEBA/);
  assert.equal(sql(`select count(*) from public.recommendation_items where session_id = '${sid}'`), "0");
  assert.equal(sql(`select string_agg(status || '/' || ai_calls || '/' || (ai_detail->0->>'tarea'), ',' order by turn_no) from public.recommendation_turns where session_id = '${sid}' and role = 'assistant'`), "ok/1/pregunta,ok/1/pregunta");
});

test("B2.4 · viewer: puede preguntar (200, sin ítems) y la falla queda registrada como degraded", { skip }, async () => {
  const doble = crearDobleProveedor([respuestaTexto(JSON.stringify(general(GUARDA))), { status: 503 }]);
  const deps = { interprete: interpretePregunta, respondedor: crearRespondedorIA(crearClienteIA({ entorno: ENTORNO_HABILITADO, fetchImpl: doble.fetchImpl })) };
  const a = await turno(VW, { texto: "¿Qué es un vino de guarda?" }, deps);
  assert.deepEqual([a.codigo, a.cuerpo.resultado, a.cuerpo.recomendaciones], [200, "responde", []], JSON.stringify(a.cuerpo));
  const f = await turno(VW, { sesionId: a.cuerpo.sesionId, texto: "¿Y el tanino?" }, deps);
  assert.deepEqual([f.codigo, f.cuerpo.estado], [200, "degradado"]);
  assert.equal(sql(`select status || '/' || error_code from public.recommendation_turns where session_id = '${a.cuerpo.sesionId}' and turn_no = 4`), "degraded/ia_proveedor_no_disponible");
});
