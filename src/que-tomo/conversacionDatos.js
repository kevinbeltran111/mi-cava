// =============================================================================
// Etapa 7.4-B2.2: lectura de conversaciones de «¿Qué tomo?» con el cliente de
// Supabase de la app (token del usuario, RLS). No escribe nada: todas las
// escrituras pasan por POST /api/que-tomo (acción «turno»).
// =============================================================================
// Permisos vigentes (7.1 y 7.4-B1): authenticated solo puede hacer SELECT de
// sus sesiones y de los turnos e ítems de sus sesiones. Además de RLS, cada
// consulta filtra por el usuario o por sesiones ya verificadas como propias.
// Solo se piden las columnas que muestra la pantalla (no las de uso de IA).
// Todas las funciones devuelven { ok, ... } y nunca lanzan.
// =============================================================================

const COLUMNAS_SESION = "id,user_id,status,started_at,context";
const COLUMNAS_TURNO = "id,session_id,turn_no,role,content,door,batch_no,status,created_at";
const COLUMNAS_ITEM = "id,session_id,batch_no,position,wine_id,wine_identity,signals,grounding";
export const LIMITE_HISTORIAL = 40;

const esConversacion = (s) => s?.context?.entrada === "que_tomo";

// Conversaciones del usuario (las más recientes por inicio) con los turnos
// necesarios para el título y la última actividad.
// → { ok: true, sesiones, turnos } | { ok: false }
export async function leerHistorial(client, userId, { limite = LIMITE_HISTORIAL } = {}) {
  try {
    const { data: sesiones, error } = await client
      .from("recommendation_sessions")
      .select(COLUMNAS_SESION)
      .eq("user_id", userId)
      .eq("context->>entrada", "que_tomo")
      .order("started_at", { ascending: false })
      .limit(limite);
    if (error) return { ok: false };
    const propias = (sesiones || []).filter((s) => s.user_id === userId && esConversacion(s));
    if (!propias.length) return { ok: true, sesiones: [], turnos: [] };
    const ids = propias.map((s) => s.id);
    const { data: turnos, error: e2 } = await client
      .from("recommendation_turns")
      .select("session_id,turn_no,role,content,door,created_at")
      .in("session_id", ids)
      .order("created_at", { ascending: false });
    if (e2) return { ok: false };
    const validos = new Set(ids);
    return { ok: true, sesiones: propias, turnos: (turnos || []).filter((t) => validos.has(t.session_id)) };
  } catch {
    return { ok: false };
  }
}

// Una conversación completa: sesión, turnos e ítems.
// → { ok: true, sesion, turnos, items } | { ok: true, sesion: null } | { ok: false }
export async function leerConversacion(client, userId, sesionId) {
  try {
    const { data: sesion, error } = await client
      .from("recommendation_sessions")
      .select(COLUMNAS_SESION)
      .eq("id", sesionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return { ok: false };
    if (!sesion || sesion.user_id !== userId || !esConversacion(sesion)) return { ok: true, sesion: null };
    const [t, i] = await Promise.all([
      client.from("recommendation_turns").select(COLUMNAS_TURNO).eq("session_id", sesionId).order("turn_no", { ascending: true }),
      client.from("recommendation_items").select(COLUMNAS_ITEM).eq("session_id", sesionId).order("batch_no", { ascending: true }).order("position", { ascending: true }),
    ]);
    if (t.error || i.error) return { ok: false };
    return {
      ok: true,
      sesion,
      turnos: (t.data || []).filter((x) => x.session_id === sesionId),
      items: (i.data || []).filter((x) => x.session_id === sesionId),
    };
  } catch {
    return { ok: false };
  }
}
