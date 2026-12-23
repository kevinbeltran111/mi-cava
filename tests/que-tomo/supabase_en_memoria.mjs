// 7.4-B1: doble EN MEMORIA de supabase-js para recorrer POST /api/que-tomo
// sin base. Solo implementa lo que usa el endpoint:
//   lectura   from(t).select(c).eq(k, v)[.order()][.range(a, b)|.maybeSingle()]
//   escritura from(t).insert(filas).select(c)[.single()]
//             from(t).update(v).eq(k, v).eq(k, v).select(c)
// 7.4-B2: además
//   from(t).update(v)...is(k, null) y filtros sobre JSON ("context->>revision")
//   RLS en lecturas de recommendation_sessions con el cliente del usuario
//   (cualquier clave distinta de la service_role): solo ve las propias.
//   barrera(n): las primeras n actualizaciones de recommendation_sessions
//   esperan a que lleguen todas, para forzar pedidos simultáneos que leyeron
//   la misma revisión.
// 7.4-B3: upsert(filas, { onConflict: "id" }); RLS de recommendation_items
//   (solo de sesiones propias) con el cliente del usuario; fallar("tabla:op")
//   hace fallar esa operación (p. ej. "recommendation_items:insert").
// 7.4-B2.1: tabla recommendation_turns (RLS: solo turnos de sesiones propias
//   con el cliente del usuario), order(col, { ascending }) y limit(n) reales,
//   y rpc("qt_registrar_turno", { p }) con la MISMA semántica que la función
//   SQL (supabase/migrations/20261212000000_etapa7_4_registrar_turno.sql):
//   valida todo antes de escribir y escribe todo o nada. barreraRpc(n): las
//   primeras n llamadas esperan a que lleguen todas antes de verificar la
//   revisión, para forzar turnos simultáneos. fallar("rpc:qt_registrar_turno")
//   simula una falla de la llamada (sin escrituras).
// Registra cada escritura en `escrituras` para verificar qué tablas se tocan.
import crypto from "node:crypto";

export const USUARIO = "00000000-0000-0000-0000-00000000c741";

// Escenario: { rol, preferencias, vinos: [{ id, nombre, bodega, varietal, stock, favorito, precio, puntuaciones: [n|null], created_at }], conocimiento }
export function crearBase(escenario) {
  const e = { rol: "editor", preferencias: null, vinos: [], conocimiento: [], ...escenario };
  const tablas = {
    profiles: [{ id: USUARIO, role: e.rol }],
    user_preferences: e.preferencias ? [{ user_id: USUARIO, ...e.preferencias }] : [],
    user_knowledge: e.conocimiento.map((k) => ({ user_id: USUARIO, status: "active", created_at: "2026-11-01T00:00:00Z", ...k })),
    wines: e.vinos.map((v, i) => ({
      id: v.id, nombre: v.nombre, bodega: v.bodega ?? null, varietal: v.varietal ?? null, anada: v.anada ?? null,
      region: v.region ?? null, lugar: v.lugar ?? null, maridaje: v.maridaje ?? null, user_id: USUARIO,
      created_at: v.created_at ?? `2026-10-${String(28 - i).padStart(2, "0")}T00:00:00Z`,
    })),
    wine_privado: e.vinos.filter((v) => v.stock !== undefined).map((v) => ({
      wine_id: v.id, user_id: USUARIO, precio: v.precio ?? null, stock: v.stock, favorito: Boolean(v.favorito),
    })),
    consumos: e.vinos.flatMap((v) => (v.puntuaciones || []).map((p, j) => ({
      id: `${v.id}-c${j + 1}`, wine_id: v.id, user_id: USUARIO, fecha: `2026-09-${String(10 + j).padStart(2, "0")}T21:00:00Z`,
      puntuacion: p, comida: null, comentario: null,
    }))),
    recommendation_sessions: [],
    recommendation_items: [],
    recommendation_events: [],
    recommendation_turns: [],
  };
  const escrituras = [];
  const control = { barrera: null, barreraRpc: null, fallas: new Set() };
  return {
    tablas, escrituras,
    fallar(clave) { control.fallas.add(clave); },
    reparar(clave) { control.fallas.delete(clave); },
    barrera(n) {
      let liberar;
      const abierta = new Promise((r) => { liberar = r; });
      control.barrera = { faltan: n, abierta, liberar };
    },
    barreraRpc(n) {
      let liberar;
      const abierta = new Promise((r) => { liberar = r; });
      control.barreraRpc = { faltan: n, abierta, liberar };
    },
    crearCliente: (_url, clave) => clienteFalso(tablas, escrituras, { admin: clave === ENTORNO.SUPABASE_SERVICE_ROLE_KEY, control }),
  };
}

function valorDe(fila, k) {
  const m = /^(\w+)->>(\w+)$/.exec(k);
  if (!m) return fila[k];
  const v = fila[m[1]]?.[m[2]];
  return v === undefined || v === null ? null : String(v);
}

function proyectar(fila, cols) {
  if (!cols || cols === "*") return { ...fila };
  return Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c, fila[c] ?? null]));
}

// --- qt_registrar_turno en memoria ---------------------------------------------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUERTAS_DB = ["food", "cellar", "discovery", "open"];
const errorQt = (message) => ({ data: null, error: { code: "P0001", message } });
const errorCheck = (message) => ({ data: null, error: { code: "23514", message } });

async function registrarTurnoEnMemoria(tablas, escrituras, control, p) {
  if (control.fallas.has("rpc:qt_registrar_turno")) return { data: null, error: { code: "XX000", message: "falla simulada rpc" } };
  // Entrada
  const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!obj(p) || !UUID_RE.test(String(p.user_id || "")) || !obj(p.context) || p.context.version_contexto !== 2
      || !obj(p.usuario) || !obj(p.asistente)) return errorQt("qt_entrada_invalida");
  const items = p.items ?? [];
  if (!Array.isArray(items) || items.length > 3) return errorQt("qt_items_invalidos");
  const perfil = tablas.profiles.find((x) => x.id === p.user_id);
  if (!perfil) return errorQt("qt_perfil_no_encontrado");
  if (items.length && !["admin", "editor"].includes(perfil.role)) return errorQt("qt_sin_cava");
  for (const it of items) {
    if (!obj(it) || !["owned", "known"].includes(it.relationship) || !UUID_RE.test(String(it.wine_id || ""))) return errorQt("qt_items_invalidos");
  }
  // «Bloqueo»: los pedidos simultáneos esperan acá y después se procesan de a uno.
  if (p.session_id && control.barreraRpc && control.barreraRpc.faltan > 0) {
    const b = control.barreraRpc;
    b.faltan -= 1;
    if (b.faltan === 0) b.liberar();
    await b.abierta;
  }
  let sesion = null;
  let rev = 0;
  let ultimo = 0;
  if (p.session_id === null || p.session_id === undefined) {
    if (!obj(p.sesion_nueva)) return errorQt("qt_entrada_invalida");
    if (!PUERTAS_DB.includes(p.sesion_nueva.mode)) return errorCheck("recommendation_sessions_mode_check");
  } else {
    if (!UUID_RE.test(String(p.session_id)) || !Number.isInteger(p.revision_esperada)) return errorQt("qt_entrada_invalida");
    sesion = tablas.recommendation_sessions.find((s) => s.id === p.session_id);
    if (!sesion || sesion.user_id !== p.user_id) return errorQt("qt_sesion_no_encontrada");
    if (sesion.status !== "active") return errorQt("qt_sesion_inactiva");
    if (sesion.context?.version_contexto !== 2 || !Number.isInteger(sesion.context?.revision)) return errorQt("qt_sesion_incompatible");
    rev = sesion.context.revision;
    if (rev !== p.revision_esperada) return errorQt("qt_turno_en_curso");
    const turnos = tablas.recommendation_turns.filter((t) => t.session_id === sesion.id);
    ultimo = turnos.reduce((m, t) => Math.max(m, t.turn_no), 0);
    const ultima = turnos.reduce((m, t) => Math.max(m, Date.parse(t.created_at)), 0);
    if (ultima && ultima < Date.now() - 2 * 3600 * 1000) return errorQt("qt_sesion_inactiva");
  }
  // CHECKs y trigger de pertenencia, antes de escribir (todo o nada).
  const contenidoUsuario = p.usuario.content ?? null;
  if (contenidoUsuario !== null && (!String(contenidoUsuario).trim() || String(contenidoUsuario).length > 1000)) return errorCheck("recommendation_turns_content_check");
  if (p.asistente.content !== null && p.asistente.content !== undefined && String(p.asistente.content).length > 4000) return errorCheck("recommendation_turns_content_check");
  if (!PUERTAS_DB.includes(p.usuario.door) || !PUERTAS_DB.includes(p.asistente.door)) return errorCheck("recommendation_turns_door_check");
  if (!["ok", "degraded", "error"].includes(p.asistente.status ?? "ok")) return errorCheck("recommendation_turns_status_check");
  const posiciones = new Set();
  for (const it of items) {
    if (!(it.position >= 1 && it.position <= 3) || posiciones.has(it.position)) return { data: null, error: { code: "23505", message: "recommendation_items_slot_key" } };
    posiciones.add(it.position);
    const vino = tablas.wines.find((w) => w.id === it.wine_id);
    if (!vino || vino.user_id !== p.user_id) return errorCheck("El vino referenciado no pertenece al usuario");
    if (!obj(it.wine_identity) || !String(it.wine_identity.nombre || "").trim()) return errorCheck("recommendation_items_wine_identity_check");
  }
  // Escrituras (sin await entre ellas: atómicas para el resto de los pedidos).
  const ahora = new Date().toISOString();
  let batch = null;
  if (items.length) {
    batch = sesion ? tablas.recommendation_items.filter((i) => i.session_id === sesion.id).reduce((m, i) => Math.max(m, i.batch_no), 0) + 1 : 1;
  }
  const tanda = batch ?? (sesion && Number.isInteger(sesion.context.tanda) ? sesion.context.tanda : 0);
  const contexto = { ...structuredClone(p.context), revision: rev + 1, tanda };
  if (!sesion) {
    sesion = {
      id: crypto.randomUUID(), user_id: p.user_id, mode: p.sesion_nueva.mode, status: "active",
      initial_input: contenidoUsuario, context: contexto, context_sufficiency: null,
      engine_version: p.sesion_nueva.engine_version ?? null, model: p.sesion_nueva.model ?? null,
      started_at: ahora, ended_at: null,
    };
    tablas.recommendation_sessions.push(sesion);
    escrituras.push({ tabla: "recommendation_sessions", op: "insert", filas: [sesion] });
  } else {
    sesion.context = contexto;
    escrituras.push({ tabla: "recommendation_sessions", op: "update", filas: [sesion] });
  }
  const turnoUsuario = {
    id: crypto.randomUUID(), session_id: sesion.id, turn_no: ultimo + 1, role: "user", content: contenidoUsuario,
    interpretation: obj(p.usuario.interpretation) ? structuredClone(p.usuario.interpretation) : null, door: p.usuario.door,
    batch_no: null, status: "ok", error_code: null, ai_calls: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0,
    latency_ms: null, ai_detail: [], created_at: ahora,
  };
  const filasItems = items.map((it) => ({
    id: crypto.randomUUID(), session_id: sesion.id, batch_no: batch, position: it.position, relationship: it.relationship,
    wine_id: it.wine_id, wine_identity: structuredClone(it.wine_identity), signals: structuredClone(it.signals ?? {}),
    grounding: it.grounding ? structuredClone(it.grounding) : null, created_at: ahora,
  }));
  const turnoAsistente = {
    id: crypto.randomUUID(), session_id: sesion.id, turn_no: ultimo + 2, role: "assistant", content: p.asistente.content ?? null,
    interpretation: null, door: p.asistente.door, batch_no: batch, status: p.asistente.status ?? "ok",
    error_code: p.asistente.error_code ?? null, ai_calls: p.asistente.ai_calls ?? 0, input_tokens: p.asistente.input_tokens ?? 0,
    output_tokens: p.asistente.output_tokens ?? 0, cost_usd: p.asistente.cost_usd ?? 0, latency_ms: p.asistente.latency_ms ?? null,
    ai_detail: Array.isArray(p.asistente.ai_detail) ? p.asistente.ai_detail : [], created_at: ahora,
  };
  tablas.recommendation_turns.push(turnoUsuario, turnoAsistente);
  tablas.recommendation_items.push(...filasItems);
  escrituras.push({ tabla: "recommendation_turns", op: "insert", filas: [turnoUsuario, turnoAsistente] });
  if (filasItems.length) escrituras.push({ tabla: "recommendation_items", op: "insert", filas: filasItems });
  return {
    data: {
      session_id: sesion.id, revision: rev + 1, turno_usuario: ultimo + 1, turno_asistente: ultimo + 2, batch_no: batch,
      context: structuredClone(contexto), items: filasItems.map((i) => ({ id: i.id, position: i.position, wine_id: i.wine_id })),
    },
    error: null,
  };
}

function clienteFalso(tablas, escrituras, { admin, control }) {
  return {
    async rpc(nombre, args) {
      if (nombre !== "qt_registrar_turno") return { data: null, error: { code: "PGRST202", message: `sin función ${nombre}` } };
      // Igual que en la base: solo service_role puede ejecutarla.
      if (!admin) return { data: null, error: { code: "42501", message: "permission denied for function qt_registrar_turno" } };
      await Promise.resolve();
      return registrarTurnoEnMemoria(tablas, escrituras, control, args?.p);
    },
    auth: {
      async getUser(t) {
        // "token-bueno" o, para el E2E en navegador, un JWT de prueba cuyo sub
        // sea el usuario del escenario.
        let sub = null;
        try { sub = JSON.parse(Buffer.from(String(t).split(".")[1], "base64url").toString()).sub; } catch { sub = null; }
        return t === "token-bueno" || sub === USUARIO ? { data: { user: { id: USUARIO } }, error: null } : { data: { user: null }, error: { message: "invalid" } };
      },
    },
    from(tabla) {
      const filtros = [];
      let cols = "*";
      let op = "select";
      let carga = null;
      let rango = null;
      let ignorar = false;
      let orden = null;
      let limite = null;
      const q = {
        select(c) { cols = c; return q; },
        eq(k, v) { filtros.push([k, v]); return q; },
        is(k, v) { filtros.push([k, v]); return q; },
        // 7.4-B2.2: filtro «in» (lectura del historial).
        in(k, valores) { filtros.push([k, { en: new Set(valores) }]); return q; },
        order(col, opciones = {}) { orden = { col, asc: opciones.ascending !== false }; return q; },
        limit(n) { limite = n; return q; },
        range(a, b) { rango = [a, b]; return q; },
        insert(filas) { op = "insert"; carga = Array.isArray(filas) ? filas : [filas]; return q; },
        update(v) { op = "update"; carga = v; return q; },
        upsert(filas, opciones = {}) { op = "upsert"; ignorar = Boolean(opciones.ignoreDuplicates); carga = Array.isArray(filas) ? filas : [filas]; return q; },
        async maybeSingle() { const { data, error } = await ejecutar(); return { data: data[0] ?? null, error }; },
        async single() { const { data, error } = await ejecutar(); return { data: data[0] ?? null, error }; },
        then(ok, mal) { return ejecutar().then(ok, mal); },
      };
      async function ejecutar() {
        const t = tablas[tabla];
        if (!t) return { data: null, error: { code: "42P01", message: `sin tabla ${tabla}` } };
        if (control.fallas.has(`${tabla}:${op}`)) return { data: null, error: { code: "XX000", message: `falla simulada ${tabla}:${op}` } };
        if (op === "upsert") {
          await Promise.resolve();
          const filas = carga.map((f) => {
            const existente = t.find((x) => x.id === f.id);
            if (existente && ignorar) return null; // ON CONFLICT DO NOTHING: no se devuelve
            if (existente) { Object.assign(existente, structuredClone(f), { updated_at: new Date().toISOString() }); return existente; }
            const nueva = { created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...structuredClone(f) };
            t.push(nueva);
            return nueva;
          });
          const nuevas = filas.filter(Boolean);
          escrituras.push({ tabla, op, filas: nuevas });
          return { data: nuevas.map((f) => proyectar(f, cols)), error: null };
        }
        if (op === "insert") {
          const nuevas = carga.map((f) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), started_at: new Date().toISOString(), ...f }));
          t.push(...nuevas);
          escrituras.push({ tabla, op, filas: nuevas });
          return { data: nuevas.map((f) => proyectar(f, cols)), error: null };
        }
        if (op === "update" && tabla === "recommendation_sessions" && control.barrera && control.barrera.faltan > 0) {
          const b = control.barrera;
          b.faltan -= 1;
          if (b.faltan === 0) b.liberar();
          await b.abierta;
        }
        let coinciden = t.filter((f) => filtros.every(([k, v]) => (v && v.en instanceof Set ? v.en.has(valorDe(f, k)) : valorDe(f, k) === v)));
        if (!admin && op === "select" && tabla === "recommendation_sessions") coinciden = coinciden.filter((f) => f.user_id === USUARIO);
        if (!admin && op === "select" && (tabla === "recommendation_items" || tabla === "recommendation_turns")) {
          const propias = new Set(tablas.recommendation_sessions.filter((x) => x.user_id === USUARIO).map((x) => x.id));
          coinciden = coinciden.filter((f) => propias.has(f.session_id));
        }
        if (op === "select" && orden) {
          const { col, asc } = orden;
          coinciden = [...coinciden].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (asc ? 1 : -1));
        }
        if (op === "select" && Number.isInteger(limite)) coinciden = coinciden.slice(0, limite);
        if (op === "update") {
          for (const f of coinciden) Object.assign(f, structuredClone(carga));
          escrituras.push({ tabla, op, filas: coinciden });
          return { data: coinciden.map((f) => proyectar(f, cols)), error: null };
        }
        const filas = rango ? coinciden.slice(rango[0], rango[1] + 1) : coinciden;
        return { data: filas.map((f) => proyectar(f, cols)), error: null };
      }
      return q;
    },
  };
}

export function resFalsa() {
  return { codigo: null, cuerpo: null, status(c) { this.codigo = c; return this; }, json(b) { this.cuerpo = b; return this; } };
}

export const ENTORNO = { VITE_SUPABASE_URL: "http://memoria.local", VITE_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "srv" };
