// =============================================================================
// Integración 7.4-B2.2: lectura de conversaciones de «¿Qué tomo?» como la hace
// la app (src/que-tomo/conversacionDatos.js con supabase-js y el token del
// usuario) contra PostgREST y PostgreSQL LOCALES con RLS real, y escrituras
// por el handler real (qt_registrar_turno real).
// Lo lanza supabase/tests/run_que_tomo_integracion.sh, al final y en
// secuencia, con usuarios propios. Sin IT_REST_URL / IT_JWT_SECRET / IT_DB se
// omite.
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { crearHandler } from "../../api/que-tomo.js";
import { leerHistorial, leerConversacion } from "../../src/que-tomo/conversacionDatos.js";
import {
  resumirConversaciones, mensajesDesdeBase, mensajesDesdeSalida, clasificarRespuesta, envioGuardado, RESULTADO_ENVIO,
} from "../../src/que-tomo/conversacion.js";

const REST = process.env.IT_REST_URL;
const SECRET = process.env.IT_JWT_SECRET;
const DB = process.env.IT_DB;
const skip = !REST || !SECRET || !DB ? "sin IT_REST_URL / IT_JWT_SECRET / IT_DB (usar run_que_tomo_integracion.sh)" : false;

// Usuarios y vinos propios de este archivo.
const A = "00000000-0000-0000-0000-00000000b2a1"; // editor
const B = "00000000-0000-0000-0000-00000000b2a2"; // otro editor
const W = { malbec: "b2200000-0000-0000-0000-000000000001", pinot: "b2200000-0000-0000-0000-000000000002", otro: "b2200000-0000-0000-0000-000000000009" };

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
    insert into auth.users (id, email) values ('${A}', 'b22-a@prueba.local'), ('${B}', 'b22-b@prueba.local');
    insert into public.profiles (id, nombre, role) values ('${A}', 'B22 A', 'editor'), ('${B}', 'B22 B', 'editor');
    insert into public.wines (id, nombre, varietal, user_id, created_at) values
      ('${W.malbec}', 'PRUEBA B22 Malbec', 'Malbec', '${A}', '2026-11-01T00:00:00Z'),
      ('${W.pinot}', 'PRUEBA B22 Pinot', 'Pinot Noir', '${A}', '2026-11-02T00:00:00Z'),
      ('${W.otro}', 'PRUEBA B22 de B', 'Syrah', '${B}', '2026-11-03T00:00:00Z');
    insert into public.wine_privado (wine_id, user_id, stock, favorito) values
      ('${W.malbec}', '${A}', 2, true), ('${W.pinot}', '${A}', 1, false), ('${W.otro}', '${B}', 2, false);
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
// Cliente como el de la app: clave anónima + token del usuario.
const clienteDe = (uid) => createClient(URL_SB, ANON(), { ...opciones, global: { headers: { Authorization: `Bearer ${tokenDe(uid)}` } } });

async function turno(uid, body) {
  const res = { codigo: null, cuerpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
  await crearHandler({ entorno: ENTORNO() })({ method: "POST", headers: { authorization: `Bearer ${tokenDe(uid)}` }, body: { accion: "turno", ...body } }, res);
  return { status: res.codigo, cuerpo: res.cuerpo };
}
const huella = (uid) => sql(`
  select (select count(*) from public.recommendation_sessions where user_id = '${uid}') || '/' ||
         (select count(*) from public.recommendation_turns t join public.recommendation_sessions s on s.id = t.session_id where s.user_id = '${uid}') || '/' ||
         (select count(*) from public.recommendation_items i join public.recommendation_sessions s on s.id = i.session_id where s.user_id = '${uid}')`);

let SID_A;

test("reconstrucción con RLS real: el historial y la conversación muestran lo mismo que se vio en vivo", { skip }, async () => {
  const r1 = await turno(A, { puerta: "cellar" });
  assert.equal(r1.status, 200, JSON.stringify(r1.cuerpo));
  SID_A = r1.cuerpo.sesionId;
  const r2 = await turno(A, { sesionId: SID_A, texto: "¿Y algo más liviano?" });
  assert.equal(r2.status, 200);

  const h = await leerHistorial(clienteDe(A), A);
  assert.equal(h.ok, true);
  const lista = resumirConversaciones(h.sesiones, h.turnos);
  assert.deepEqual(lista.map((x) => [x.id, x.titulo, x.vigente]), [[SID_A, "Elegir de mi cava", true]]);

  const c = await leerConversacion(clienteDe(A), A, SID_A);
  assert.equal(c.ok, true);
  assert.ok(c.turnos.every((t) => !("cost_usd" in t) && !("input_tokens" in t) && !("interpretation" in t)), "no se leen columnas de uso de IA");
  const m = mensajesDesdeBase(c.turnos, c.items);
  assert.deepEqual(m.map((x) => x.rol), ["usuario", "asistente", "usuario", "asistente"]);
  const [, vivo] = mensajesDesdeSalida({ puerta: "cellar" }, r1.cuerpo);
  assert.equal(m[1].texto, vivo.texto);
  assert.deepEqual(m[1].recomendaciones.map((x) => [x.itemId, x.wineId, x.rol, x.explicacion]),
    vivo.recomendaciones.map((x) => [x.itemId, x.wineId, x.rol, x.explicacion]));
  assert.ok(m[1].recomendaciones.every((x) => x.explicacion && x.explicacion.length > 0), "explicación persistida (C)");
  assert.equal(sql(`select count(*) from public.recommendation_items where session_id = '${SID_A}' and grounding ? 'explicacion' and grounding ? 'afirmaciones'`),
    String(r1.cuerpo.recomendaciones.length));
});

test("aislamiento: otro usuario no ve el historial ni la conversación, aunque pida el id o se haga pasar por el dueño", { skip }, async () => {
  const rb = await turno(B, { puerta: "cellar" });
  assert.equal(rb.status, 200);
  const hb = await leerHistorial(clienteDe(B), B);
  assert.deepEqual(hb.sesiones.map((s) => s.id), [rb.cuerpo.sesionId]);
  assert.ok(!hb.turnos.some((t) => t.session_id === SID_A));
  assert.deepEqual(await leerConversacion(clienteDe(B), B, SID_A), { ok: true, sesion: null });
  // Con el token de B pero diciendo ser A: RLS no devuelve nada de A.
  const suplantado = await leerHistorial(clienteDe(B), A);
  assert.deepEqual([suplantado.ok, suplantado.sesiones.length], [true, 0]);
  assert.deepEqual(await leerConversacion(clienteDe(B), A, SID_A), { ok: true, sesion: null });
  // Lectura directa de turnos e ítems de A con el token de B: vacía.
  const cb = clienteDe(B);
  for (const tabla of ["recommendation_turns", "recommendation_items"]) {
    const { data, error } = await cb.from(tabla).select("id").eq("session_id", SID_A);
    assert.deepEqual([error, data], [null, []], tabla);
  }
  // Sin usuario (solo la clave anónima): nada.
  const anon = createClient(URL_SB, ANON(), opciones);
  const { data: s } = await anon.from("recommendation_sessions").select("id");
  assert.deepEqual(s ?? [], []);
  // Escribir directo tampoco: solo el servidor confirma turnos.
  const { error: ins } = await clienteDe(A).from("recommendation_turns").insert({ session_id: SID_A, turn_no: 99, role: "user", content: "x", door: "open" });
  assert.ok(ins, "authenticated no inserta turnos");
});

test("reintento seguro: respuesta perdida → la comprobación en la base lo encuentra y no se reenvía; sin duplicados", { skip }, async () => {
  const antes = await leerConversacion(clienteDe(A), A, SID_A);
  const usuarioAntes = antes.turnos.filter((t) => t.role === "user").length;
  const envio = { sesionId: SID_A, texto: "¿Qué abro hoy?" };
  const real = await turno(A, envio);
  assert.equal(real.status, 200);
  assert.equal(clasificarRespuesta({ status: 0, cuerpo: null }), RESULTADO_ENVIO.INCIERTO, "la app no recibió la respuesta");
  const despues = await leerConversacion(clienteDe(A), A, SID_A);
  assert.equal(envioGuardado({ turnosUsuarioAntes: usuarioAntes, turnosDespues: despues.turnos, envio }), true);
  assert.equal(sql(`select count(*) from public.recommendation_turns where session_id = '${SID_A}' and role = 'user' and content = '¿Qué abro hoy?'`), "1");
});

test("vencimiento: tras 2 horas sin actividad se consulta pero no se continúa, sin escrituras", { skip }, async () => {
  sql(`
    alter table public.recommendation_turns disable trigger trg_recommendation_turns_guard;
    update public.recommendation_turns set created_at = now() - interval '2 hours 5 minutes' where session_id = '${SID_A}';
    alter table public.recommendation_turns enable trigger trg_recommendation_turns_guard;
  `);
  const h = await leerHistorial(clienteDe(A), A);
  assert.deepEqual(resumirConversaciones(h.sesiones, h.turnos).map((x) => [x.id, x.vigente]), [[SID_A, false]]);
  const c = await leerConversacion(clienteDe(A), A, SID_A);
  assert.ok(mensajesDesdeBase(c.turnos, c.items).length >= 4, "se puede consultar");
  const antes = huella(A);
  const r = await turno(A, { sesionId: SID_A, texto: "sigo" });
  assert.equal(clasificarRespuesta(r), RESULTADO_ENVIO.VENCIDA);
  assert.equal(huella(A), antes, "no escribió nada");
  // Una conversación nueva sí.
  const n = await turno(A, { puerta: "cellar" });
  assert.equal(n.status, 200);
  assert.notEqual(n.cuerpo.sesionId, SID_A);
});
