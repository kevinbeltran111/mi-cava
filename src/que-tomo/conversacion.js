// =============================================================================
// Etapa 7.4-B2.2: lógica pura de la conversación «¿Qué tomo?» (sin React ni
// red), para poder probarla con node --test.
// =============================================================================
// Vigencia: una conversación vence 2 horas después de su último mensaje (la
// misma regla que aplican api/_que-tomo/turno.js e qt_registrar_turno). Las
// vencidas se consultan, pero no se continúan.
//
// Reintento seguro: según la respuesta del servidor se sabe si el mensaje NO
// se guardó (se puede reenviar), si quedó en duda (hay que comprobarlo en la
// base antes de reenviar) o si la conversación cambió o venció.
// =============================================================================

export const VIGENCIA_MS = 2 * 60 * 60 * 1000;
export const MAX_TEXTO = 1000;

// Publicación inicial sin IA: la escritura libre está OCULTA salvo que la
// variable de compilación VITE_QT_ESCRITURA_LIBRE valga exactamente "true".
// Solo cambia la interfaz: no habilita la IA ni modifica el servidor.
export const escrituraLibreHabilitada = (valor) => valor === "true";
export const AVISO_ESCRITURA = "Próximamente podrás conversar sobre vinos";

export const AVISO_VIGENCIA = "La conversación se cierra tras 2 horas sin actividad. Podés consultarla desde el historial.";

// Sugerencias: solo capacidades disponibles hoy (B2.2). Comida y
// descubrimiento llegan en B4 y B5.
export const SUGERENCIAS = Object.freeze([{ puerta: "cellar", etiqueta: "Elegir de mi cava" }]);

// 7.4-B2.2: la sugerencia inicial se ofrece mientras la conversación no
// recibió ninguna recomendación. Una vez que la hubo (en vivo o al recuperar
// la conversación), desaparece: repetirla devolvería los mismos vinos. En una
// conversación nueva vuelve a estar. Si se usó y no hubo recomendaciones (p.
// ej. cava sin botellas), sigue disponible.
export function sugerenciasDisponibles(mensajes) {
  const huboRecomendacion = (mensajes || []).some((m) => m.rol === "asistente" && (m.recomendaciones || []).length > 0);
  return huboRecomendacion ? [] : SUGERENCIAS;
}

const ETIQUETA_PUERTA = Object.freeze({
  cellar: "Elegir de mi cava",
  food: "Acompañar una comida",
  discovery: "Quiero que me sorprendas",
  open: "Conversación",
});

export const etiquetaDePuerta = (puerta) => ETIQUETA_PUERTA[puerta] || ETIQUETA_PUERTA.open;

// ¿Sigue vigente? Sin actividad registrada (conversación nueva, todavía sin
// guardar) se considera vigente.
export function estaVigente(ultimaActividad, ahora = Date.now()) {
  if (!ultimaActividad) return true;
  const t = typeof ultimaActividad === "number" ? ultimaActividad : Date.parse(ultimaActividad);
  if (!Number.isFinite(t)) return false;
  return ahora - t <= VIGENCIA_MS;
}

// Milisegundos hasta el vencimiento (0 si ya venció; null si no hay actividad).
export function msHastaVencer(ultimaActividad, ahora = Date.now()) {
  if (!ultimaActividad) return null;
  const t = typeof ultimaActividad === "number" ? ultimaActividad : Date.parse(ultimaActividad);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, t + VIGENCIA_MS - ahora);
}

// Título: el primer mensaje escrito o, si empezó con una sugerencia, su
// etiqueta. Se recorta a `max` caracteres sin cortar palabras si se puede.
export function tituloDeConversacion(primerTurnoUsuario, max = 60) {
  const texto = String(primerTurnoUsuario?.content ?? "").replace(/\s+/g, " ").trim();
  if (!texto) return etiquetaDePuerta(primerTurnoUsuario?.door);
  if (texto.length <= max) return texto;
  const corte = texto.slice(0, max);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max * 0.6 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

// Fecha legible en es-AR: «Hoy, 14:32», «Ayer, 09:05» o «12 de dic., 18:40».
export function fechaLegible(iso, ahora = Date.now()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hora = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const hoy = new Date(ahora);
  const diff = Math.round((dia(hoy) - dia(d)) / 86400000);
  if (diff === 0) return `Hoy, ${hora}`;
  if (diff === 1) return `Ayer, ${hora}`;
  const opciones = { day: "numeric", month: "short" };
  if (d.getFullYear() !== hoy.getFullYear()) opciones.year = "numeric";
  return `${d.toLocaleDateString("es-AR", opciones)}, ${hora}`;
}

// Resumen de cada conversación para el historial, ordenado por actividad
// reciente. `turnos`: filas { session_id, turn_no, role, content, door,
// created_at } (al menos el primer turno y el último de cada sesión).
export function resumirConversaciones(sesiones, turnos, ahora = Date.now()) {
  const porSesion = new Map();
  for (const t of turnos || []) {
    const r = porSesion.get(t.session_id) || { primero: null, ultima: null };
    if (t.role === "user" && (!r.primero || t.turn_no < r.primero.turn_no)) r.primero = t;
    if (!r.ultima || Date.parse(t.created_at) > Date.parse(r.ultima)) r.ultima = t.created_at;
    porSesion.set(t.session_id, r);
  }
  return (sesiones || [])
    .map((s) => {
      const r = porSesion.get(s.id);
      if (!r || !r.ultima) return null; // sin mensajes: no es una conversación para mostrar
      return {
        id: s.id,
        titulo: tituloDeConversacion(r.primero),
        inicio: s.started_at,
        ultimaActividad: r.ultima,
        vigente: s.status === "active" && estaVigente(r.ultima, ahora),
      };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.ultimaActividad) - Date.parse(a.ultimaActividad));
}

// --- Mensajes -----------------------------------------------------------------

// Recomendación tal como la muestra la pantalla (viene del servidor en vivo
// o se reconstruye desde recommendation_items).
function recDeItem(i) {
  const g = i.grounding && typeof i.grounding === "object" && !Array.isArray(i.grounding) ? i.grounding : {};
  return {
    itemId: i.id,
    posicion: i.position,
    rol: i.position === 1 ? "principal" : "alternativa",
    wineId: i.wine_id ?? null,
    vino: i.wine_identity || {},
    explicacion: typeof g.explicacion === "string" ? g.explicacion : null,
    exploracion: Boolean(i.signals?.exploracion),
  };
}

// Reconstruye los mensajes desde la base: turnos (orden por turn_no) e ítems
// (se asocian al turno del asistente por batch_no).
export function mensajesDesdeBase(turnos, items) {
  const porTanda = new Map();
  for (const i of items || []) {
    const lista = porTanda.get(i.batch_no) || [];
    lista.push(i);
    porTanda.set(i.batch_no, lista);
  }
  return [...(turnos || [])]
    .sort((a, b) => a.turn_no - b.turn_no)
    .map((t) => {
      if (t.role === "user") {
        return { id: t.id ?? `t${t.turn_no}`, rol: "usuario", texto: t.content ?? null, puerta: t.door, etiqueta: t.content ? null : etiquetaDePuerta(t.door) };
      }
      const recs = t.batch_no ? (porTanda.get(t.batch_no) || []).sort((a, b) => a.position - b.position).map(recDeItem) : [];
      return {
        id: t.id ?? `t${t.turn_no}`,
        rol: "asistente",
        texto: t.content ?? "",
        estado: t.status === "error" ? "error" : t.status === "degraded" ? "degradado" : "ok",
        recomendaciones: recs,
        avisos: [],
        enVivo: false,
      };
    });
}

// Mensajes nuevos a partir de una respuesta 200 de la acción «turno».
export function mensajesDesdeSalida(envio, salida) {
  const usuario = {
    id: `u-${salida.sesionId}-${salida.turno - 1}`,
    rol: "usuario",
    texto: envio.texto ?? null,
    puerta: envio.puerta ?? null,
    etiqueta: envio.texto ? null : etiquetaDePuerta(envio.puerta),
  };
  const asistente = {
    id: `a-${salida.sesionId}-${salida.turno}`,
    rol: "asistente",
    texto: salida.texto ?? "",
    estado: salida.estado,
    recomendaciones: (salida.recomendaciones || []).map((r) => ({
      itemId: r.itemId,
      posicion: r.posicion,
      rol: r.rol,
      wineId: r.wineId,
      vino: r.vino || {},
      explicacion: r.explicacion ?? null,
      exploracion: Boolean(r.exploracion),
    })),
    // sin_ia repite lo que ya dice el texto degradado: no se muestra dos veces.
    avisos: (salida.avisos || []).filter((a) => a.codigo !== "sin_ia"),
    enVivo: true,
  };
  return [usuario, asistente];
}

// --- Envío y reintentos -----------------------------------------------------------

export const RESULTADO_ENVIO = Object.freeze({
  OK: "ok",
  NO_GUARDADO: "no_guardado", // el servidor confirma que no escribió nada: se puede reenviar
  INCIERTO: "incierto", // no sabemos si se guardó: comprobar antes de reenviar
  EN_CURSO: "en_curso", // otro mensaje se guardó antes sobre esta conversación
  VENCIDA: "vencida", // la conversación ya no se puede continuar
  INVALIDO: "invalido", // el pedido no es válido; reenviar igual no sirve
});

// Clasifica la respuesta de la acción «turno». Las respuestas con `codigo`
// las produjo el handler: los errores de validación, permisos, sesión,
// motor y persistencia se devuelven SIN haber escrito (la confirmación es
// atómica). Sin `codigo` (red caída, tiempo agotado de la plataforma,
// respuesta ilegible) no se puede saber.
export function clasificarRespuesta({ status, cuerpo }) {
  if (status === 200 && cuerpo?.version && cuerpo?.sesionId) return RESULTADO_ENVIO.OK;
  const codigo = cuerpo?.codigo;
  if (!codigo) return RESULTADO_ENVIO.INCIERTO;
  if (codigo === "turno_en_curso") return RESULTADO_ENVIO.EN_CURSO;
  if (["sesion_inactiva", "sesion_no_encontrada", "sesion_incompatible"].includes(codigo)) return RESULTADO_ENVIO.VENCIDA;
  if (status === 400) return RESULTADO_ENVIO.INVALIDO;
  return RESULTADO_ENVIO.NO_GUARDADO;
}

// Mensaje para la persona según el resultado (los textos del servidor ya
// vienen en castellano; se usan cuando existen).
export function mensajeDeFalla(resultado, cuerpo) {
  switch (resultado) {
    case RESULTADO_ENVIO.NO_GUARDADO:
      return cuerpo?.error ? `${cuerpo.error.replace(/\.?$/, ".")} Tu mensaje no se guardó.` : "No pudimos enviar tu mensaje. No se guardó: podés reintentarlo.";
    case RESULTADO_ENVIO.INCIERTO:
      return "No pudimos confirmar si tu mensaje llegó. Lo comprobamos antes de volver a enviarlo.";
    case RESULTADO_ENVIO.EN_CURSO:
      return "La conversación recibió otro mensaje al mismo tiempo, desde otra pestaña o dispositivo. La actualizamos: revisala antes de enviar.";
    case RESULTADO_ENVIO.VENCIDA:
      return "Esta conversación ya se cerró. Podés empezar una nueva.";
    case RESULTADO_ENVIO.INVALIDO:
    default:
      return cuerpo?.error || "No pudimos enviar tu mensaje.";
  }
}

// Después de una respuesta incierta: ¿el mensaje quedó guardado? Compara los
// turnos de usuario antes y después del envío.
export function envioGuardado({ turnosUsuarioAntes, turnosDespues, envio }) {
  const usuario = (turnosDespues || []).filter((t) => t.role === "user").sort((a, b) => a.turn_no - b.turn_no);
  if (usuario.length <= turnosUsuarioAntes) return false;
  const ultimo = usuario[usuario.length - 1];
  const texto = envio.texto ? String(envio.texto).trim() : null;
  return texto ? String(ultimo.content ?? "").trim() === texto : ultimo.content == null && (!envio.puerta || ultimo.door === envio.puerta);
}

// Conversación nueva con respuesta incierta: buscar en el historial una
// conversación que no existía antes del envío y cuyo primer mensaje coincide.
export function conversacionCreadaPorEnvio({ idsPrevios, conversaciones, primerosTurnos, envio, desde }) {
  const previos = new Set(idsPrevios || []);
  const texto = envio.texto ? String(envio.texto).trim() : null;
  const candidatas = (conversaciones || []).filter((c) => !previos.has(c.id) && Date.parse(c.inicio) >= desde - 60_000);
  for (const c of candidatas) {
    const t = (primerosTurnos || []).find((x) => x.session_id === c.id && x.turn_no === 1);
    if (!t) continue;
    if (texto ? String(t.content ?? "").trim() === texto : t.content == null && t.door === envio.puerta) return c.id;
  }
  return null;
}

// Stock y disponibilidad ACTUALES de un vino recomendado (la tarjeta muestra
// el estado de hoy, no el del momento de la recomendación).
export function estadoActualDeVino(wineId, vinosPorId) {
  const w = wineId ? vinosPorId.get(wineId) : null;
  if (!w) return { existe: false, stock: null };
  return { existe: true, stock: Number.isInteger(w.stock) ? w.stock : null, foto: w.foto ?? null };
}
