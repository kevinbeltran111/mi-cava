import { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  Plus,
  X,
  Search,
  Wine,
  Trash2,
  Camera,
  UtensilsCrossed,
  Loader2,
  User,
  LogIn,
  LogOut,
  Mail,
  Shield,
  MapPin,
  Package,
  SlidersHorizontal,
  Heart,
  ArrowLeft,
  Pencil,
  WineOff,
  GalleryVertical,
  LayoutGrid,
  List,
} from "lucide-react";
import { supabase } from "./supabaseClient";
// Etapa 7.2-B: onboarding de preferencias (lógica y UI fuera de este archivo).
import { Onboarding, InvitacionOnboarding, MisPreferencias } from "./onboarding/Onboarding.jsx";
import { CARGA, ESTADOS, PASOS, leerPreferencias, omitirOnboarding, pasoParaReanudar } from "./onboarding/preferencias.js";
import { decidirOnboarding, rolConCava, lecturaConTiempoLimite, escrituraConTiempoLimite } from "./onboarding/flujo.js";
// 7.4-B2.2: «¿Qué tomo?» conversacional reemplaza el acceso a «Elegir de mi
// cava». El código anterior (que-tomo/ElegirDeMiCava.jsx) se conserva sin
// acceso desde la navegación.
import { QueTomo, CONSULTA_VISTA_MOVIL } from "./que-tomo/QueTomo.jsx";
import { leerReservaDeVino, quitarReserva } from "./que-tomo/api.js";

// Expone el cliente para poder probar cosas desde la consola del navegador
// mientras no tenemos el botón de Administración visible en pantalla.
if (typeof window !== "undefined") window.supabase = supabase;

// ========================================================================
// INSTRUMENTACIÓN TEMPORAL DE DIAGNÓSTICO — UX-10 (P0)
// Solo logging de lectura, no cambia ningún estado ni condición de render.
// Remover este bloque y todos los llamados a dbg(...) una vez cerrado el
// diagnóstico (buscar "UX10" para ubicarlos todos).
// ========================================================================
let __ux10Seq = 0;
function dbg(label, data) {
  __ux10Seq += 1;
  const t = typeof performance !== "undefined" ? performance.now().toFixed(1) : Date.now();
  // eslint-disable-next-line no-console
  console.log(`[UX10 #${__ux10Seq} t=${t}ms] ${label}`, data !== undefined ? data : "");
}
// ========================================================================

// ---- Palette ----
const BORDEAUX = "#4A1420";
const BORDEAUX_DARK = "#38101A";
const GOLD = "#B8934A";
const GOLD_SOFT = "#D9C9A3";
const CREAM = "#F6EFE4";
const CARD_BG = "#FFFCF6";
const INK = "#2B211C";
const MUTED = "#8B7355";
const BORDER = "#E4D9C8";
const DANGER = "#8B3A3A";

const STAR_PATH =
  "M12 .587l3.668 7.568L24 9.423l-6 5.847L19.335 24 12 19.897 4.665 24 6 15.27 0 9.423l8.332-1.268z";

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
// 7.2-B: la misma paleta, agrupada para pasarla a los componentes del onboarding.
const TEMA = { BORDEAUX, BORDEAUX_DARK, GOLD, GOLD_SOFT, CREAM, CARD_BG, INK, MUTED, BORDER, DANGER, SERIF, SANS };

const PHOTOS_BUCKET = "etiquetas";

function uid() {
  return crypto.randomUUID();
}

function compressImageToBlob(file, maxDim = 700, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round(height * (maxDim / width));
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round(width * (maxDim / height));
          height = maxDim;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function StarIcon({ fillPercent, size }) {
  return (
    <span style={{ position: "relative", display: "inline-block", width: size, height: size, flexShrink: 0 }}>
      <svg viewBox="0 0 24 24" width={size} height={size} style={{ position: "absolute", top: 0, left: 0 }}>
        <path d={STAR_PATH} fill={BORDER} />
      </svg>
      <span style={{ position: "absolute", top: 0, left: 0, width: `${fillPercent}%`, height: "100%", overflow: "hidden" }}>
        <svg viewBox="0 0 24 24" width={size} height={size}>
          <path d={STAR_PATH} fill={GOLD} />
        </svg>
      </span>
    </span>
  );
}

function StarRating({ value, onChange, size = 24, readOnly = false }) {
  const handleClick = (e, starIndex) => {
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const half = clickX < rect.width / 2;
    onChange(half ? starIndex - 0.5 : starIndex);
  };
  return (
    <div style={{ display: "flex", gap: 3 }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fillPercent = Math.max(0, Math.min(1, value - (i - 1))) * 100;
        return (
          <div key={i} onClick={(e) => handleClick(e, i)} style={{ cursor: readOnly ? "default" : "pointer" }}>
            <StarIcon fillPercent={fillPercent} size={size} />
          </div>
        );
      })}
    </div>
  );
}

function BottlePlaceholder({ size = 36 }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: `linear-gradient(160deg, ${BORDEAUX} 0%, ${BORDEAUX_DARK} 100%)`,
      }}
    >
      <Wine size={size} color={GOLD_SOFT} strokeWidth={1.3} />
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "block", marginBottom: 16 }}>
      <span style={{ display: "block", fontSize: 13, color: MUTED, marginBottom: 6, fontFamily: SANS }}>{label}</span>
      {children}
    </label>
  );
}

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "10px 12px",
  fontSize: 15,
  borderRadius: 8,
  border: `1px solid ${BORDER}`,
  background: "#FFFDFA",
  color: INK,
  fontFamily: SANS,
  outline: "none",
};

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function avgOf(ratings) {
  const values = Object.values(ratings || {}).map((r) => r.valor);
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function formatFecha(iso) {
  return new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });
}

// UX-07: timestamp numérico de la fecha de incorporación, para usar en
// comparators de orden. Una fecha nula/inválida cae a 0 (en vez de NaN) para
// que ese vino quede al final del orden descendente por fecha, sin romper
// el resultado del sort.
function fechaTime(fechaAgregado) {
  const t = new Date(fechaAgregado).getTime();
  return Number.isNaN(t) ? 0 : t;
}

// Compone el texto visible del campo "Origen" a partir de lugar/region
// (ambos estructurados, provistos por la IA), evitando duplicar el texto
// cuando coinciden. No hace el camino inverso: nunca se parsea este texto
// para reconstruir region/lugar.
function composeOrigen(lugar, region) {
  const l = (lugar || "").trim();
  const r = (region || "").trim();
  if (l && r) return l.toLowerCase() === r.toLowerCase() ? l : `${l}, ${r}`;
  return l || r || "";
}

// UX-19: normalización estricta para comparar nombre/bodega al detectar
// posibles duplicados. Minúsculas, sin acentos/diacríticos, espacios
// colapsados y sin puntuación simple. No es una normalización "difusa":
// no reordena palabras, no corrige errores de tipeo, no usa sinónimos.
function normalizarTexto(s) {
  return (s || "")
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[.,;:!¡?¿'"()\[\]{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// UX-19: detección estricta de posibles duplicados dentro de la cava del
// usuario, evaluada únicamente al guardar un vino NUEVO. Coincide solo por
// nombre + bodega (normalizados) + añada exacta. El varietal NO participa
// del matching. Si falta la añada en el borrador o en el vino existente,
// o si las añadas difieren, no se considera coincidencia. No hay matching
// difuso ni asistido por IA. Devuelve un array con todos los vinos
// existentes que coinciden (0, 1, o más de uno).
function findDuplicateMatches(draft, existingWines) {
  const nombreDraft = normalizarTexto(draft?.nombre);
  const bodegaDraft = normalizarTexto(draft?.bodega);
  const anadaDraft = draft?.anada != null && draft.anada !== "" ? String(draft.anada).trim() : "";

  if (!nombreDraft || !bodegaDraft || !anadaDraft) return [];

  return (existingWines || []).filter((w) => {
    // UX-20 (D8): el propio vino del borrador nunca es "duplicado de sí
    // mismo". Puede aparecer en la lista si un intento anterior de este
    // mismo alta ya creó la fila en `wines` y falló un paso posterior
    // (wine_privado o el consumo de "Lo estoy probando").
    if (draft?.id && w?.id === draft.id) return false;
    const anadaExistente = w?.anada != null && w.anada !== "" ? String(w.anada).trim() : "";
    if (!anadaExistente || anadaExistente !== anadaDraft) return false;
    if (normalizarTexto(w?.nombre) !== nombreDraft) return false;
    if (normalizarTexto(w?.bodega) !== bodegaDraft) return false;
    return true;
  });
}

// UX-20: un vino "guardado" es el que está en la biblioteca sin stock y sin
// ningún consumo registrado. Se deriva SIEMPRE del estado actual (no hay
// campo propio en la base): si después se compra (stock > 0) o se prueba
// (consumos > 0), deja de serlo automáticamente. Única fuente de verdad
// para el badge "🔖 Guardado" de WineCard y para el filtro "Guardados".
function esGuardado(w) {
  return (w?.stock ?? 0) === 0 && (w?.vecesConsumido ?? 0) === 0;
}

// UX-21: texto y colores del indicador de estado, extraídos tal cual de
// WineCard para que las tres vistas de la biblioteca (Tarjetas, Cuadrícula
// compacta, Lista compacta) muestren exactamente el mismo estado.
// stock > 0 → "Tengo N" (dorado si N <= 2); stock 0 + 0 consumos →
// Guardado; stock 0 + consumos → Tomado.
function estadoVino(w) {
  const stock = w?.stock ?? 0;
  if (stock === 0) {
    return { texto: esGuardado(w) ? "🔖 Guardado" : "⚪ Tomado", background: "#8B8578", color: "#fff" };
  }
  // "Tengo " y el número van como dos textos separados, igual que el JSX
  // original de WineCard (`🟢 Tengo {stock}`), para un render idéntico.
  return { texto: "🟢 Tengo ", numero: stock, background: stock <= 2 ? GOLD : "#4A8B5C", color: stock <= 2 ? BORDEAUX_DARK : "#fff" };
}

function EstadoBadge({ wine, style }) {
  const e = estadoVino(wine);
  return (
    <span style={{ background: e.background, color: e.color, fontSize: 10.5, fontWeight: 700, padding: "3px 7px", borderRadius: 999, ...style }}>
      {e.texto}
      {e.numero}
    </span>
  );
}

// ---------- Login (link mágico) ----------
function LoginModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [notAuthorized, setNotAuthorized] = useState(false);

  const [showRequest, setShowRequest] = useState(false);
  const [reqNombre, setReqNombre] = useState("");
  const [reqEmail, setReqEmail] = useState("");
  const [reqSending, setReqSending] = useState(false);
  const [reqSent, setReqSent] = useState(false);
  const [reqError, setReqError] = useState(null);

  const handleSend = async () => {
    setSending(true);
    setError(null);
    setNotAuthorized(false);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: false },
    });
    setSending(false);
    if (error) {
      if (/rate limit/i.test(error.message || "")) {
        setError("Ya pediste un link hace poco — esperá un minuto y probá de nuevo.");
      } else {
        setNotAuthorized(true);
        setReqEmail(email.trim());
      }
      return;
    }
    setSent(true);
  };

  const handleSendRequest = async () => {
    setReqSending(true);
    setReqError(null);
    const { error } = await supabase.from("access_requests").insert({
      nombre: reqNombre.trim(),
      email: reqEmail.trim(),
    });
    setReqSending(false);
    if (error) {
      if (error.code === "23505") {
        setReqError("Ya hay una solicitud pendiente con ese mail — esperá a que la revisemos.");
      } else {
        setReqError("No se pudo enviar la solicitud. Probá de nuevo en un momento.");
      }
      return;
    }
    setReqSent(true);
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 60 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: CARD_BG, borderRadius: 14, padding: 28, maxWidth: 360, width: "100%", boxShadow: "0 20px 60px rgba(43,33,28,0.35)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 20, color: BORDEAUX }}>Iniciar sesión</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED }}>
            <X size={20} />
          </button>
        </div>

        {sent ? (
          <p style={{ color: INK, fontSize: 14, lineHeight: 1.6 }}>
            Te mandamos un link a <strong>{email}</strong>. Abrilo desde este mismo dispositivo para entrar.
          </p>
        ) : reqSent ? (
          <div>
            <p style={{ color: INK, fontSize: 14, fontWeight: 600, margin: "0 0 6px" }}>Solicitud enviada</p>
            <p style={{ color: MUTED, fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>
              Recibimos tu solicitud. Cuando sea aprobada, vas a poder ingresar a CavaVinos.
            </p>
          </div>
        ) : showRequest ? (
          <>
            <p style={{ color: MUTED, fontSize: 13.5, marginBottom: 14 }}>Dejanos tu nombre y tu mail para solicitar acceso.</p>
            <input
              style={{ ...inputStyle, marginBottom: 10 }}
              placeholder="Tu nombre"
              value={reqNombre}
              onChange={(e) => setReqNombre(e.target.value)}
            />
            <div style={{ position: "relative", marginBottom: 12 }}>
              <Mail size={15} color={MUTED} style={{ position: "absolute", left: 12, top: 12 }} />
              <input
                style={{ ...inputStyle, paddingLeft: 34 }}
                type="email"
                placeholder="tu@mail.com"
                value={reqEmail}
                onChange={(e) => setReqEmail(e.target.value)}
              />
            </div>
            {reqError && <p style={{ color: DANGER, fontSize: 13, marginBottom: 10 }}>{reqError}</p>}
            <button
              disabled={!reqNombre.trim() || !reqEmail.trim() || reqSending}
              onClick={handleSendRequest}
              style={{ width: "100%", padding: "11px 0", borderRadius: 8, border: "none", background: reqNombre.trim() && reqEmail.trim() ? BORDEAUX : BORDER, color: reqNombre.trim() && reqEmail.trim() ? CREAM : MUTED, fontWeight: 700, fontSize: 14, cursor: reqNombre.trim() && reqEmail.trim() ? "pointer" : "not-allowed" }}
            >
              {reqSending ? "Enviando..." : "Solicitar acceso"}
            </button>
            <button
              onClick={() => setShowRequest(false)}
              style={{ background: "none", border: "none", color: MUTED, textDecoration: "underline", cursor: "pointer", fontSize: 12.5, padding: "10px 0 0", display: "block", width: "100%", textAlign: "center" }}
            >
              Volver
            </button>
          </>
        ) : (
          <>
            <p style={{ color: MUTED, fontSize: 13.5, marginBottom: 14 }}>
              Solo pueden entrar quienes fueron invitados. Ingresá tu mail y te mandamos un link para entrar (sin contraseña).
            </p>
            <div style={{ position: "relative", marginBottom: 12 }}>
              <Mail size={15} color={MUTED} style={{ position: "absolute", left: 12, top: 12 }} />
              <input
                style={{ ...inputStyle, paddingLeft: 34 }}
                type="email"
                placeholder="tu@mail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && email.trim() && handleSend()}
              />
            </div>
            {error && <p style={{ color: DANGER, fontSize: 13, marginBottom: 10 }}>{error}</p>}
            <button
              disabled={!email.trim() || sending}
              onClick={handleSend}
              style={{ width: "100%", padding: "11px 0", borderRadius: 8, border: "none", background: email.trim() ? BORDEAUX : BORDER, color: email.trim() ? CREAM : MUTED, fontWeight: 700, fontSize: 14, cursor: email.trim() ? "pointer" : "not-allowed" }}
            >
              {sending ? "Enviando..." : "Enviar link"}
            </button>

            {notAuthorized && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${BORDER}`, textAlign: "center" }}>
                <p style={{ color: INK, fontSize: 13.5, margin: "0 0 4px", fontWeight: 600 }}>Todavía no tenés acceso a CavaVinos.</p>
                <p style={{ color: MUTED, fontSize: 13, margin: "0 0 10px" }}>Si querés probar la aplicación, podés solicitar acceso.</p>
                <button
                  onClick={() => setShowRequest(true)}
                  style={{ background: "none", border: `1px solid ${GOLD}`, color: BORDEAUX, borderRadius: 8, padding: "9px 16px", cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}
                >
                  Solicitar acceso
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Elegir nombre la primera vez (después de loguearse) ----------
function ProfileSetup({ onSubmit }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <div style={{ minHeight: "100vh", background: CREAM, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: SANS }}>
      <div style={{ background: CARD_BG, borderRadius: 14, padding: 30, maxWidth: 360, width: "100%", textAlign: "center", boxShadow: "0 10px 30px rgba(74,20,32,0.12)" }}>
        <h2 style={{ fontFamily: SERIF, color: BORDEAUX, margin: "0 0 6px", fontSize: 22 }}>¡Ya estás dentro!</h2>
        <p style={{ color: MUTED, fontSize: 13.5, margin: "0 0 18px" }}>¿Cómo querés que aparezca tu nombre en la cava?</p>
        <input
          style={{ ...inputStyle, marginBottom: 12, textAlign: "center" }}
          placeholder="Tu nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          disabled={!name.trim() || saving}
          onClick={async () => {
            setSaving(true);
            await onSubmit(name.trim());
          }}
          style={{ width: "100%", padding: "11px 0", borderRadius: 8, border: "none", background: name.trim() ? BORDEAUX : BORDER, color: name.trim() ? CREAM : MUTED, fontWeight: 700, fontSize: 14, cursor: name.trim() ? "pointer" : "not-allowed" }}
        >
          {saving ? "Guardando..." : "Continuar"}
        </button>
      </div>
    </div>
  );
}

// ---------- Wine form/detail modal ----------
function WineModal({ wine, myUserId, myName, canEdit, accessToken, existingWines, onSave, onDelete, onRate, onAbrir, onSaveExperiencia, onRegistrarExperiencia, onToggleFavorito, onAgregarBotella, onOpenWine, onCancel, abrirAlEntrar = false, onAperturaConfirmada, onLeerReserva, onQuitarReserva }) {
  const isNew = !wine;
  const isAuthor = isNew || (wine.userId === myUserId && canEdit);
  // UX-08: separa consulta (ficha de solo lectura) de edición dentro del
  // mismo WineModal, reutilizando todo el estado/lógica existente. Un vino
  // nuevo nunca pasa por "view": entra directo al flujo de alta de siempre.
  const [viewMode, setViewMode] = useState(isNew ? "edit" : "view");
  const [entryMode, setEntryMode] = useState(isNew ? "photo" : "manual"); // 'manual' | 'photo'
  const [identifyBlob, setIdentifyBlob] = useState(null);
  const [identifyPreview, setIdentifyPreview] = useState(null);
  const [identifying, setIdentifying] = useState(false);
  const [identifyError, setIdentifyError] = useState(null);
  const [multipleWines, setMultipleWines] = useState(false);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState(false);
  const [showPhotoZoom, setShowPhotoZoom] = useState(false);
  const [techNotes, setTechNotes] = useState(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [draft, setDraft] = useState(
    wine
      ? { ...wine }
      : { id: uid(), nombre: "", bodega: "", varietal: "", anada: "", precio: "", maridaje: "", region: null, lugar: "", stock: 1, favorito: false, foto: null, userId: myUserId }
  );
  const [photoBlob, setPhotoBlob] = useState(null);
  // UX-08: última versión conocida como "guardada" de este vino, usada para
  // restaurar el draft al cancelar una edición sin perder cambios hechos por
  // otras vías (Abrir una botella) mientras tanto. Se actualiza solo cuando
  // algo se persiste de verdad (ver handleAbrirConfirm y handleSubmit).
  const [persisted, setPersisted] = useState(wine ? { ...wine } : null);
  const [myRating, setMyRating] = useState(wine?.ratings?.[myUserId]?.valor || 0);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  // ---- Etapa 5: Abrir + experiencias ----
  const [experiencias, setExperiencias] = useState(null);
  // 7.4-B4: «Abrir esta botella» desde «Elegir de mi cava» abre la ficha con
  // el mismo diálogo de confirmación ya visible (flujo de apertura existente).
  const [confirmAbrir, setConfirmAbrir] = useState(() => Boolean(abrirAlEntrar) && !isNew && (wine?.stock ?? 0) > 0);
  // 7.4-B4: reserva «para una ocasión especial» (estado persistido).
  const [reservaEstado, setReservaEstado] = useState(isNew || !onLeerReserva ? "no_aplica" : "cargando");
  const [quitandoReserva, setQuitandoReserva] = useState(false);
  const [reservaError, setReservaError] = useState(null);
  const [abriendo, setAbriendo] = useState(false);
  const [abrirResultado, setAbrirResultado] = useState(null); // { stock, consumoId } o { error }
  const [showExperienciaForm, setShowExperienciaForm] = useState(false);
  const [expPuntuacion, setExpPuntuacion] = useState(0);
  const [expComida, setExpComida] = useState("");
  const [expComentario, setExpComentario] = useState("");
  const [savingExperiencia, setSavingExperiencia] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // UX-08C.1: estado de carga de "+ Agregar botella" (reposición), separado
  // de `abriendo` (que es para registrar un consumo, acción distinta).
  const [agregandoBotella, setAgregandoBotella] = useState(false);
  // UX-08C.1: selector de cantidad para "+ Agregar botella" — vive siempre
  // en el resumen personal, independiente del stock actual (semántica
  // AGREGAR = incorporar stock, separada de ABRIR = consumir).
  const [showAgregarBotellaDialog, setShowAgregarBotellaDialog] = useState(false);
  const [cantidadAgregar, setCantidadAgregar] = useState(1);
  // UX-08C.1: feedback de error de "+ Agregar botella", mostrado dentro del
  // propio diálogo (ver AgregarBotellaDialog) en vez de depender del banner
  // global, que queda tapado por este mismo modal.
  const [agregarBotellaError, setAgregarBotellaError] = useState(null);

  // ---- UX-11/12/13: error/estado en línea de guardar, eliminar y favorito ----
  // Ninguno de estos reemplaza al banner global `saveError` (que sigue
  // existiendo para errores de carga general) — son el feedback *principal*
  // para acciones que ocurren con este modal abierto, donde ese banner queda
  // tapado por el overlay (zIndex 50) y nunca llega a verse.
  const [submitError, setSubmitError] = useState(null); // error de Guardar (alta o edición)
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [togglingFavorito, setTogglingFavorito] = useState(false);
  const [favoritoError, setFavoritoError] = useState(null);

  // ---- UX-19: prevención de vinos duplicados (solo relevante para altas) ----
  // `duplicateMatch` es el vino existente detectado como posible duplicado al
  // pulsar Guardar en un alta nueva; mientras está seteado, el modal muestra
  // la pantalla "Ya está en tu cava" en lugar de la revisión de datos normal.
  const [duplicateMatch, setDuplicateMatch] = useState(null);
  const [addingToExisting, setAddingToExisting] = useState(false);
  const [addToExistingError, setAddToExistingError] = useState(null);

  // ---- UX-20: intención del alta (solo isNew) ----
  // "probando" | "tengo" | "guardar". Sin preselección (D3): Guardar queda
  // deshabilitado hasta que el usuario elija conscientemente una opción.
  const [intencion, setIntencion] = useState(null);
  // Experiencia opcional del alta "Lo estoy probando" (D4). Se escribe en
  // `consumos` recién cuando el usuario confirma Guardar.
  const [altaPuntuacion, setAltaPuntuacion] = useState(0);
  const [altaComida, setAltaComida] = useState("");
  const [altaComentario, setAltaComentario] = useState("");
  // UX-20 (D8): true si un intento anterior de ESTE alta ya creó el vino
  // (wines + wine_privado) y falló un paso posterior. En el reintento no se
  // vuelve a evaluar UX-19 (el vino ya existe y es este mismo).
  const [vinoCreadoEnAlta, setVinoCreadoEnAlta] = useState(false);

  // ---- UX-20 (D6): "Probé este vino" desde la ficha existente ----
  // Experiencia sin stock: nunca toca wine_privado. El consumo se crea
  // recién al confirmar el formulario (no hay DELETE sobre consumos).
  const [showProbeForm, setShowProbeForm] = useState(false);
  const [probePuntuacion, setProbePuntuacion] = useState(0);
  const [probeComida, setProbeComida] = useState("");
  const [probeComentario, setProbeComentario] = useState("");
  const [savingProbe, setSavingProbe] = useState(false);
  const [probeError, setProbeError] = useState(null);

  const loadExperiencias = async () => {
    if (isNew) return;
    const { data, error } = await supabase.from("consumos").select("*").eq("wine_id", wine.id).order("fecha", { ascending: false });
    if (!error) setExperiencias(data || []);
  };

  useEffect(() => {
    loadExperiencias();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 7.4-B4: al abrir la ficha se lee si el vino está reservado.
  useEffect(() => {
    if (isNew || !onLeerReserva) return;
    let vigente = true;
    onLeerReserva(wine.id).then((r) => {
      if (vigente) setReservaEstado(r.ok ? (r.reservado ? "reservado" : "libre") : "error");
    });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleQuitarReserva = async () => {
    if (quitandoReserva) return;
    setQuitandoReserva(true);
    setReservaError(null);
    const r = await onQuitarReserva(wine.id);
    setQuitandoReserva(false);
    if (r.ok) setReservaEstado("libre");
    else setReservaError("No se pudo quitar la reserva. Revisá tu conexión y probá de nuevo.");
  };

  const handleAbrirConfirm = async () => {
    setAbriendo(true);
    setConfirmAbrir(false);
    try {
      const result = await onAbrir(draft.id);
      // 7.4-B4: la apertura quedó confirmada (registrar_consumo respondió).
      onAperturaConfirmada?.(result.consumoId, result.stock);
      setDraft((w) => ({ ...w, stock: result.stock }));
      setPersisted((p) => (p ? { ...p, stock: result.stock } : p));
      setAbrirResultado(result);
      await loadExperiencias();
    } catch (err) {
      setAbrirResultado({ error: err.message || "No se pudo registrar la apertura" });
    } finally {
      setAbriendo(false);
    }
  };

  // UX-08C: toggle de favorito directo desde la ficha, sin pasar por el
  // submit completo de edición. Si `onToggleFavorito` confirma éxito,
  // actualiza localmente draft/persisted; si falla, no toca nada (el
  // corazón se queda como estaba, igual que onSave nunca muestra un dato
  // falso ante error). UX-11/12/13: no optimista a propósito (se mantiene
  // igual) — solo se agrega `togglingFavorito` para no permitir un segundo
  // tap mientras la request está en vuelo, y un mensaje de error pequeño y
  // visible dentro de la ficha ante fallo (antes solo existía el banner
  // global, tapado por este mismo modal). Sin mensaje de éxito: el corazón
  // cambiando ya es la confirmación.
  const handleToggleFavorito = async () => {
    setTogglingFavorito(true);
    setFavoritoError(null);
    const nuevoValor = !draft.favorito;
    const ok = await onToggleFavorito(draft.id, nuevoValor);
    if (ok) {
      setDraft((w) => ({ ...w, favorito: nuevoValor }));
      setPersisted((p) => (p ? { ...p, favorito: nuevoValor } : p));
    } else {
      setFavoritoError("No se pudo actualizar el favorito. Probá de nuevo.");
    }
    setTogglingFavorito(false);
  };

  // UX-08C.1: "+ Agregar botella" (reposición) — suma `cantidad` al stock
  // existente sin crear un consumo ni un vino nuevo, y sin tocar
  // precio/favorito. La resolución de stock+cantidad se hace en el cliente
  // (ver onAgregarBotella en App: SELECT stock fresco → UPDATE), aceptando
  // el pequeño riesgo de concurrencia para esta beta. Solo se actualiza
  // draft/persisted si la escritura fue exitosa — ante error no se muestra
  // ningún incremento ficticio. UX-11/12/13: ante fallo, el diálogo se queda
  // abierto con la cantidad ya elegida intacta (nada nuevo acá, ya
  // funcionaba así) y ahora además muestra el motivo dentro del propio
  // diálogo, en vez de depender del banner global tapado por este modal.
  const handleAgregarBotellaClick = async (cantidad) => {
    setAgregandoBotella(true);
    setAgregarBotellaError(null);
    try {
      const nuevoStock = await onAgregarBotella(draft.id, cantidad);
      if (nuevoStock != null) {
        setDraft((w) => ({ ...w, stock: nuevoStock }));
        setPersisted((p) => (p ? { ...p, stock: nuevoStock } : p));
        setShowAgregarBotellaDialog(false);
        setCantidadAgregar(1);
      } else {
        setAgregarBotellaError("No se pudo agregar la botella. Probá de nuevo.");
      }
    } finally {
      setAgregandoBotella(false);
    }
  };

  const handleGuardarExperienciaInicial = async () => {
    if (!abrirResultado?.consumoId) return;
    setSavingExperiencia(true);
    await onSaveExperiencia(abrirResultado.consumoId, {
      puntuacion: expPuntuacion > 0 ? expPuntuacion : null,
      comida: expComida.trim() || null,
      comentario: expComentario.trim() || null,
    });
    setSavingExperiencia(false);
    setShowExperienciaForm(false);
    setAbrirResultado(null);
    setExpPuntuacion(0);
    setExpComida("");
    setExpComentario("");
    await loadExperiencias();
  };

  // UX-11/12/13 (P0): solo recarga el historial (y por lo tanto, solo se
  // considera "guardado") cuando `onSaveExperiencia` confirma éxito. El
  // resultado se devuelve tal cual a ExperienceRow, que es quien decide si
  // sale de edición o se queda mostrando el error con lo ya escrito.
  const handleSaveExperienciaEdit = async (consumoId, data) => {
    const result = await onSaveExperiencia(consumoId, data);
    if (result?.ok) {
      await loadExperiencias();
    }
    return result;
  };

  // UX-20 (D6): cierra el formulario de "Probé este vino" descartando lo
  // escrito (no se creó nada todavía: el consumo solo existe tras confirmar).
  const closeProbeForm = () => {
    setShowProbeForm(false);
    setProbePuntuacion(0);
    setProbeComida("");
    setProbeComentario("");
    setProbeError(null);
  };

  // UX-20 (D6): crea un consumo sin tocar stock. Ante error, el formulario
  // queda abierto con lo escrito intacto y el motivo visible.
  const handleProbeSave = async () => {
    setSavingProbe(true);
    setProbeError(null);
    const result = await onRegistrarExperiencia(draft.id, {
      puntuacion: probePuntuacion > 0 ? probePuntuacion : null,
      comida: probeComida.trim() || null,
      comentario: probeComentario.trim() || null,
    });
    setSavingProbe(false);
    if (result?.ok) {
      closeProbeForm();
      await loadExperiencias();
    } else {
      setProbeError(result?.error || "No se pudo registrar la experiencia. Probá de nuevo.");
    }
  };

  // UX-20 (D4): experiencia opcional del alta "Lo estoy probando". Solo se
  // informan los campos que el usuario completó.
  const experienciaAlta = () => ({
    puntuacion: altaPuntuacion > 0 ? altaPuntuacion : null,
    comida: altaComida.trim() || null,
    comentario: altaComentario.trim() || null,
  });

  const update = (key, val) => setDraft((w) => ({ ...w, [key]: val }));
  const setStock = (val) => setDraft((w) => ({ ...w, stock: Math.max(0, Math.round(Number(val) || 0)) }));

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const blob = await compressImageToBlob(file);
      setPhotoBlob(blob);
      update("foto", URL.createObjectURL(blob));
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleIdentifyPhotoPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIdentifyError(null);
    setMultipleWines(false);
    const blob = await compressImageToBlob(file);
    setIdentifyBlob(blob);
    setIdentifyPreview(URL.createObjectURL(blob));
  };

  // Descarta la foto elegida y vuelve a la superficie vacía de selección.
  // La usan tanto "←" (cuando ya hay una foto pero todavía no se analizó)
  // como "Elegir otra foto" cuando la IA detecta más de un vino.
  const clearPickedPhoto = () => {
    setIdentifyBlob(null);
    setIdentifyPreview(null);
    setIdentifyError(null);
    setMultipleWines(false);
  };

  const runIdentify = async () => {
    if (!identifyBlob) return;
    setIdentifying(true);
    setIdentifyError(null);
    setMultipleWines(false);
    try {
      const base64 = await blobToBase64(identifyBlob);
      const resp = await fetch("/api/identify-wine", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ imageBase64: base64 }),
      });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result.error || "No se pudo identificar la etiqueta");

      const r = result.result || {};

      // Una foto = un vino. Si la IA detecta más de una botella/etiqueta sin
      // que ninguna sea inequívocamente la principal, no completamos nada ni
      // elegimos arbitrariamente una — pedimos otra foto.
      if (r.multiples_vinos) {
        setMultipleWines(true);
        return;
      }

      // Cada identificación exitosa reemplaza los campos correspondientes
      // por completo (nunca cae de vuelta al valor que ya estaba en el
      // draft): si el usuario volvió atrás y analizó una foto distinta, el
      // resultado nuevo no debe mezclarse con el de la identificación
      // anterior. region/lugar (Origen) ya seguían esta misma regla.
      setDraft((w) => ({
        ...w,
        nombre: r.nombre || "",
        bodega: r.bodega || "",
        varietal: r.varietal || "",
        anada: r.anada || "",
        // "Origen" es un único campo visible para el usuario, pero region/lugar
        // siguen existiendo por separado para no afectar búsqueda/filtros/persistencia.
        // region queda con el valor estructurado que dio la IA; se muestra
        // compuesto junto con lugar dentro del campo Origen. Si el usuario edita
        // Origen a mano (ver updateOrigen), region se limpia — nunca se vuelve
        // a parsear el texto compuesto para reconstruirla.
        region: r.region || null,
        lugar: composeOrigen(r.lugar, r.region) || "",
        precio: r.precio != null ? r.precio : "",
        maridaje: r.maridaje || "",
      }));
      setTechNotes(r.notas_tecnicas || null);
      // La foto usada para identificar queda también como foto del vino,
      // así no hay que sacarla dos veces (no se guarda nada todavía —
      // recién se sube si el usuario confirma "Guardar" más abajo).
      setPhotoBlob(identifyBlob);
      update("foto", identifyPreview);
      if (r.advertencia) setIdentifyError(r.advertencia);
      setEntryMode("manual");
    } catch (err) {
      setIdentifyError(err.message || "No se pudo identificar la etiqueta");
    } finally {
      setIdentifying(false);
    }
  };

  // La IA ayuda pero nunca bloquea: si falla, o el usuario prefiere no usarla,
  // se pasa igual a la pantalla de datos, conservando la foto ya tomada/elegida
  // (si la hay) y dejando region en null porque no hay dato estructurado de IA.
  const skipIdentification = () => {
    if (identifyBlob) {
      setPhotoBlob(identifyBlob);
      update("foto", identifyPreview);
    }
    setDraft((w) => ({ ...w, region: null }));
    setIdentifyError(null);
    setEntryMode("manual");
  };

  // Origen es el único campo geográfico visible/editable en el alta. Si el
  // usuario lo modifica a mano, region se limpia a null: puede estar
  // corrigiendo justamente un dato geográfico mal identificado, y no
  // queremos conservar silenciosamente un valor que ya no es confiable.
  // No se intenta reconstruir ni parsear region a partir de este texto.
  const updateOrigen = (val) => setDraft((w) => ({ ...w, lugar: val, region: null }));

  // Navegación interna de "Agregar vino" (solo isNew tiene más de un paso).
  // "←" retrocede un paso sin cerrar el modal; X/Cancelar (onCancel) siguen
  // abandonando el alta por completo, sin cambios.
  const canGoBack =
    isNew && !identifying && ((entryMode === "photo" && !!identifyPreview) || entryMode === "manual");

  const goBack = () => {
    if (!canGoBack) return;
    if (entryMode === "manual") {
      // Vuelve al paso de la foto conservando tanto la foto ya elegida como
      // todo lo que el usuario haya completado en el draft — retroceder no
      // debe borrar trabajo por sí solo.
      setEntryMode("photo");
    } else {
      clearPickedPhoto();
    }
  };

  // UX-20 (D3): en un alta, además, hace falta haber elegido una intención.
  const canSave = draft.nombre.trim().length > 0 && !processingPhoto && !saving && (!isNew || intencion != null);
  const ratingsEntries = Object.entries(wine?.ratings || {}).filter(([id]) => id !== myUserId);
  // UX-08: se muestra el formulario editable cuando es un alta nueva, o
  // cuando es un vino existente en modo edición y el usuario tiene permiso
  // para editar. En cualquier otro caso (viewMode "view", o sin permiso) se
  // muestra la ficha de consulta de solo lectura.
  const showEditForm = isNew || (viewMode === "edit" && isAuthor);

  // UX-08: el resumen de puntuación de la ficha se calcula en vivo a partir
  // de las experiencias ya cargadas por este modal (loadExperiencias), no
  // de un valor cacheado en el prop `wine` — así se refleja al instante
  // después de "Abrir una botella" o de puntuar una experiencia, sin
  // depender de que el componente padre vuelva a pasar un `wine` fresco.
  const experienciasPuntuadas = (experiencias || []).filter((e) => e.puntuacion != null);
  const experienciaPromedio =
    experienciasPuntuadas.length > 0
      ? experienciasPuntuadas.reduce((s, e) => s + Number(e.puntuacion), 0) / experienciasPuntuadas.length
      : null;

  // UX-11/12/13 (P0): `onSave` ahora devuelve { ok, error } en vez de un
  // booleano — ver handleSave en App. Regla: un error nunca cierra el modal
  // ni descarta el draft/foto, en ningún caso (alta o edición). Si falla, nos
  // quedamos exactamente donde estábamos (showEditForm sigue en true, draft
  // intacto) y se muestra `submitError` inline, con Guardar disponible para
  // reintentar sin perder nada de lo ya completado. El cierre del modal para
  // un alta nueva exitosa lo sigue haciendo App (handleSave llama a
  // setShowForm(false) solo cuando ok === true) — acá no hace falta tocar
  // nada para ese caso.
  const performSave = async () => {
    setSaving(true);
    setSubmitError(null);
    try {
      // UX-08: la puntuación general (ratings) deja de ser una fuente activa
      // de escritura desde la UX — guardar una edición ya no dispara
      // onRate/handleRate como efecto colateral. La tabla, sus datos
      // históricos y la función handleRate quedan intactos, simplemente no
      // se llaman más desde aquí.
      if (isNew) {
        // UX-20: el stock inicial depende de la intención elegida. Solo
        // "Lo tengo en mi cava" incorpora botellas (mínimo 1). "Solo quiero
        // guardarlo" y "Lo estoy probando" quedan con stock 0 — nunca se
        // simula +1/−1. El precio se conserva tal como esté en el borrador
        // en las tres intenciones (D7).
        const draftAGuardar = {
          ...draft,
          stock: intencion === "tengo" ? Math.max(1, Math.round(Number(draft.stock) || 0)) : 0,
        };
        if (intencion === "probando") {
          // `mantenerAbierto`: App no cierra el modal todavía, porque falta
          // crear el consumo. Si el consumo falla, el vino ya existe (estado
          // válido: guardado) y el modal queda abierto para reintentar.
          const result = await onSave(draftAGuardar, photoBlob, true, { mantenerAbierto: true });
          if (!result?.ok) {
            setSubmitError(result?.error || "No se pudo guardar. Revisá tu conexión y probá de nuevo.");
            return;
          }
          setVinoCreadoEnAlta(true);
          const exp = await onRegistrarExperiencia(draft.id, experienciaAlta());
          if (!exp?.ok) {
            setSubmitError("El vino quedó guardado en tu cava, pero no se pudo registrar la experiencia. Probá de nuevo.");
            return;
          }
          onCancel();
          return;
        }
        const result = await onSave(draftAGuardar, photoBlob, true);
        if (!result?.ok) {
          setSubmitError(result?.error || "No se pudo guardar. Revisá tu conexión y probá de nuevo.");
        }
        // Éxito: App ya cierra el modal (handleSave), igual que antes.
        return;
      }
      const result = await onSave(draft, photoBlob, isNew);
      if (result?.ok) {
        if (!isNew) {
          // Vino existente guardado con éxito: no se cierra el modal, se
          // vuelve a la ficha de consulta ya actualizada con lo recién
          // guardado.
          setPersisted({ ...draft });
          setPhotoBlob(null);
          setViewMode("view");
        }
        // isNew + éxito: App ya cierra el modal (handleSave), no hay nada
        // más que hacer acá.
      } else {
        // Error (alta o edición): nos quedamos tal cual estábamos — ni
        // showEditForm ni draft/photoBlob cambian — y mostramos el motivo.
        setSubmitError(result?.error || "No se pudo guardar. Revisá tu conexión y probá de nuevo.");
      }
    } finally {
      setSaving(false);
    }
  };

  // UX-19: punto de entrada de "Guardar" para un alta nueva. Solo en ese
  // caso (nunca en edición de un vino existente) se evalúa primero si hay
  // una coincidencia estricta en la cava actual. Si hay exactamente una
  // coincidencia, se detiene el guardado y se muestra la pantalla "Ya está
  // en tu cava" en su lugar. Si no hay ninguna, o si hay más de una (caso
  // de duplicados preexistentes, no resuelto automáticamente por ahora),
  // se procede con el guardado normal sin mostrar advertencia.
  const handleSubmit = async () => {
    // UX-20 (D8): si este mismo alta ya creó el vino en un intento anterior,
    // el reintento no vuelve a evaluar duplicados — solo completa lo que
    // faltó (ver performSave).
    if (isNew && !vinoCreadoEnAlta) {
      const matches = findDuplicateMatches(draft, existingWines);
      if (matches.length === 1) {
        setDuplicateMatch(matches[0]);
        return;
      }
    }
    await performSave();
  };

  // UX-19: "Guardar como otro vino" — continúa el alta normal sin volver a
  // evaluar duplicados en este mismo intento (evita el loop de advertencia).
  const handleSaveAsNew = async () => {
    setDuplicateMatch(null);
    await performSave();
  };

  // UX-19: "Agregar a este vino" — nunca crea una fila nueva en `wines`.
  // Reutiliza `onAgregarBotella` para sumar stock al vino existente
  // detectado como duplicado, preservando su identidad e historial
  // (consumos/experiencias) intactos. Si el draft nuevo trae un precio
  // cargado, se actualiza también el precio del vino existente en la MISMA
  // operación de escritura que el stock (ver handleAgregarBotella en App),
  // para no comprometer la atomicidad del stock. Si el draft no trae
  // precio, el precio existente queda sin tocar. Si falla, el modal de alta
  // permanece abierto, con el draft intacto, mostrando un error reintentable.
  const handleAddToExisting = async () => {
    if (!duplicateMatch) return;
    // UX-20 (D5) — "Solo quiero guardarlo": el vino ya está en la cava, no
    // se escribe nada (ni stock, ni precio, ni consumos). Se lleva al
    // usuario a la ficha existente.
    if (intencion === "guardar") {
      onOpenWine(duplicateMatch);
      return;
    }
    setAddingToExisting(true);
    setAddToExistingError(null);
    // UX-20 (D5) — "Lo estoy probando": la experiencia se registra sobre la
    // ficha existente. Regla estricta: nunca modifica stock (aunque el vino
    // existente tenga stock > 0) ni precio.
    if (intencion === "probando") {
      try {
        const exp = await onRegistrarExperiencia(duplicateMatch.id, experienciaAlta());
        if (!exp?.ok) {
          setAddToExistingError("No se pudo registrar la experiencia en el vino existente. Probá de nuevo.");
          return;
        }
        onCancel();
      } finally {
        setAddingToExisting(false);
      }
      return;
    }
    try {
      const precioDraft = draft.precio !== "" && draft.precio != null ? Number(draft.precio) : null;
      const nuevoPrecio = precioDraft != null && !Number.isNaN(precioDraft) ? precioDraft : null;
      const nuevoStock = await onAgregarBotella(duplicateMatch.id, draft.stock, nuevoPrecio);
      if (nuevoStock == null) {
        setAddToExistingError("No se pudo agregar la botella al vino existente. Probá de nuevo.");
        return;
      }
      onCancel();
    } catch (err) {
      console.error(err);
      setAddToExistingError("No se pudo agregar la botella al vino existente. Probá de nuevo.");
    } finally {
      setAddingToExisting(false);
    }
  };

  // UX-08: Cancelar en modo edición de un vino existente no cierra el
  // modal — descarta los cambios no guardados (restaurando el draft desde
  // la última versión persistida conocida) y vuelve a la ficha de consulta.
  // La X general sigue cerrando el modal completo en cualquier modo (sin
  // cambios ahí). No aplica a isNew: el alta no tiene ficha de consulta.
  const handleCancelEdit = () => {
    setDraft(persisted ? { ...persisted } : { ...wine });
    setPhotoBlob(null);
    setSubmitError(null);
    setViewMode("view");
  };

  // UX-11/12/13 (P0/P1): eliminar solo cierra el modal tras éxito confirmado
  // por el servidor. El diálogo de confirmación se queda abierto (con sus
  // botones deshabilitados vía `confirming`) mientras `onDelete` está en
  // vuelo, para que no se pueda disparar una segunda eliminación — no hace
  // falta ninguna confirmación adicional, alcanza con bloquear esta. Ante
  // error: se cierra solo el diálogo de confirmación (no el modal), el vino
  // sigue existiendo y visible, y `deleteError` se muestra en el footer del
  // formulario para poder reintentar.
  const handleDeleteConfirm = async () => {
    setDeleting(true);
    setDeleteError(null);
    const result = await onDelete(draft.id);
    if (result?.ok) {
      onCancel(); // el vino ya no existe — cierra el modal por completo
    } else {
      setDeleting(false);
      setShowDeleteConfirm(false);
      setDeleteError(result?.error || "No se pudo eliminar el vino. Probá de nuevo.");
    }
  };

  // UX-08C: un único listener de Escape, con prioridad de capas (de más alta
  // a más baja) para que un solo keypress cierre solo una capa. Alcance
  // limitado a vinos existentes: en el alta (isNew) no se agrega ningún
  // comportamiento nuevo, queda tal cual estaba. Para "Editar" sin overlay,
  // Escape equivale exactamente a Cancelar (descarta cambios, vuelve a la
  // ficha) — nunca a cerrar todo el modal, igual que ya decidimos para el
  // botón Cancelar en UX-08B. Un solo addEventListener con cleanup en cada
  // re-registro: no hay riesgo de listeners duplicados ni de leak.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (showPhotoZoom) { setShowPhotoZoom(false); return; }
      if (showPhotoSourceSheet) { setShowPhotoSourceSheet(false); return; }
      // UX-08C.1: el selector de "+ Agregar botella" es otra capa superpuesta
      // más — misma prioridad que confirmAbrir/showDeleteConfirm, cierra solo
      // el diálogo sin tocar nada más.
      if (showAgregarBotellaDialog) { setShowAgregarBotellaDialog(false); return; }
      if (confirmAbrir) { setConfirmAbrir(false); return; }
      if (showDeleteConfirm) { setShowDeleteConfirm(false); return; }
      if (isNew) return; // alta: sin cambios, fuera de alcance de esta tarea
      // UX-20: el formulario de "Probé este vino" es otra capa — Escape lo
      // cierra (descartando lo escrito, nada se guardó) sin cerrar la ficha.
      if (showProbeForm) { if (!savingProbe) closeProbeForm(); return; }
      if (showEditForm) { handleCancelEdit(); return; }
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPhotoZoom, showPhotoSourceSheet, showAgregarBotellaDialog, confirmAbrir, showDeleteConfirm, isNew, showEditForm, showProbeForm, savingProbe, persisted, wine, onCancel]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 50 }} onClick={onCancel}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: CARD_BG, borderRadius: 14, width: "100%", maxWidth: !isNew && !showEditForm ? 640 : 480, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(43,33,28,0.35)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px", borderBottom: `1px solid ${BORDER}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {canGoBack && (
              <button
                onClick={goBack}
                style={{ background: "none", border: "none", cursor: "pointer", color: INK, padding: 4, flexShrink: 0 }}
                aria-label="Atrás"
              >
                <ArrowLeft size={20} />
              </button>
            )}
            <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22, color: BORDEAUX, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{isNew ? "Agregar vino" : draft.nombre || "Vino"}</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {/* UX-08C: favorito accesible directo desde la ficha, sin pasar
                por Editar. Mismo criterio de visibilidad que el lápiz
                (ficha de consulta, no en el alta). El control que ya existe
                dentro del formulario de edición se mantiene sin cambios. */}
            {!isNew && isAuthor && viewMode === "view" && (
              <button
                onClick={handleToggleFavorito}
                disabled={togglingFavorito}
                style={{ background: "none", border: "none", cursor: togglingFavorito ? "default" : "pointer", color: draft.favorito ? DANGER : MUTED, padding: 4, opacity: togglingFavorito ? 0.5 : 1 }}
                aria-label={draft.favorito ? "Quitar de favoritos" : "Marcar como favorito"}
              >
                <Heart size={19} fill={draft.favorito ? DANGER : "none"} />
              </button>
            )}
            {/* UX-08: entrada deliberada al formulario de edición existente,
                visible solo en la ficha de consulta y solo para quien tiene
                permiso de edición (mismo criterio que ya filtraba el
                formulario). No aparece en el alta (isNew). UX-08C: tampoco
                mientras "Abrir una botella" tiene un resultado pendiente de
                responder ("Ahora no" / "Contar cómo estuvo"), para no
                esconder ese paso al entrar a edición. */}
            {!isNew && isAuthor && viewMode === "view" && !abrirResultado && !showProbeForm && (
              <button
                onClick={() => setViewMode("edit")}
                style={{ background: "none", border: "none", cursor: "pointer", color: BORDEAUX, padding: 4 }}
                aria-label="Editar vino"
              >
                <Pencil size={19} />
              </button>
            )}
            <button onClick={onCancel} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 4 }} aria-label="Cerrar">
              <X size={20} />
            </button>
          </div>
        </div>

        <div style={{ padding: 20 }}>
          {entryMode === "photo" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "6px 0" }}>
              {/* Superficie principal completa y clickeable (punto 1): al
                  tocarla se abre el selector Sacar foto / Elegir de la
                  galería. Reemplaza a los dos botones que antes estaban
                  siempre visibles por separado. */}
              <div
                onClick={() => { if (!identifying && !multipleWines) setShowPhotoSourceSheet(true); }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                  padding: identifyPreview ? 12 : "28px 16px",
                  borderRadius: 12,
                  border: `1.5px dashed ${GOLD}`,
                  background: CREAM,
                  cursor: identifying || multipleWines ? "default" : "pointer",
                }}
              >
                {identifyPreview ? (
                  <img src={identifyPreview} alt="Etiqueta a identificar" style={{ width: 170, aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 10 }} />
                ) : (
                  <>
                    <Camera size={30} color={BORDEAUX} strokeWidth={1.4} />
                    <div style={{ textAlign: "center" }}>
                      <p style={{ margin: "0 0 4px", fontSize: 15.5, fontWeight: 700, color: BORDEAUX, fontFamily: SERIF }}>
                        Identificar desde una foto
                      </p>
                      <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                        Sacá una foto o elegí una de tu galería y Mi Cava completa los datos por vos.
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Dos puntos de entrada explícitos (cámara / galería), un único
                  handler compartido (handleIdentifyPhotoPick) — mismo flujo de
                  compresión, preview e identificación para ambos casos. Los
                  inputs quedan ocultos y se disparan desde el sheet. */}
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleIdentifyPhotoPick} style={{ display: "none" }} />
              <input ref={galleryInputRef} type="file" accept="image/*" onChange={handleIdentifyPhotoPick} style={{ display: "none" }} />

              {multipleWines ? (
                <>
                  <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "12px 14px", borderRadius: 8, fontSize: 13 }}>
                    <strong style={{ display: "block", marginBottom: 4 }}>Veo más de un vino en la foto</strong>
                    Para identificarlo mejor, elegí o sacá una foto donde se vea un solo vino.
                  </div>
                  <button
                    onClick={clearPickedPhoto}
                    style={{ padding: "11px 0", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, cursor: "pointer", fontSize: 14, fontWeight: 600 }}
                  >
                    Elegir otra foto
                  </button>
                </>
              ) : (
                <>
                  {identifyError && (
                    <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13 }}>
                      {identifyError}
                    </div>
                  )}

                  <button
                    disabled={!identifyBlob || identifying}
                    onClick={runIdentify}
                    style={{ padding: "11px 0", borderRadius: 8, border: "none", background: identifyBlob && !identifying ? BORDEAUX : BORDER, color: identifyBlob && !identifying ? CREAM : MUTED, cursor: identifyBlob && !identifying ? "pointer" : "not-allowed", fontSize: 14, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                  >
                    {identifying ? (
                      <>
                        <Loader2 size={16} style={{ animation: "spin 0.8s linear infinite" }} /> Analizando etiqueta...
                      </>
                    ) : (
                      "Analizar"
                    )}
                  </button>

                  {/* La carga manual ya no es una alternativa visible en el
                      estado inicial (punto 2): solo aparece como vía de
                      recuperación si la IA falla. skipIdentification no
                      cambió — conserva la foto y pasa a "Revisá los datos". */}
                  {identifyError && (
                    <button
                      onClick={skipIdentification}
                      style={{ background: "none", border: "none", color: MUTED, textDecoration: "underline", cursor: "pointer", fontSize: 12.5, padding: 0 }}
                    >
                      Completar los datos manualmente
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {entryMode === "manual" && (
          <>
          {techNotes && (
            <div style={{ background: CREAM, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "10px 12px", fontSize: 12.5, color: MUTED, marginBottom: 16 }}>
              <strong style={{ color: INK }}>Revisá la información identificada antes de guardar.</strong> Info técnica detectada: {techNotes}
            </div>
          )}
          {showEditForm ? (
          isNew && duplicateMatch ? (
            <>
              {/* UX-19: pantalla en línea "Ya está en tu cava" — se muestra en
                  lugar de "Revisá los datos" cuando, al pulsar Guardar en un
                  alta nueva, se detectó exactamente un vino existente con el
                  mismo nombre + bodega (normalizados) + añada. No crea una
                  fila nueva en `wines`: las dos acciones de abajo reutilizan
                  o continúan el flujo existente. */}
              <p style={{ margin: "0 0 14px", fontFamily: SERIF, fontSize: 17, color: BORDEAUX, fontWeight: 700, textAlign: "center" }}>
                Este vino ya está en tu cava
              </p>

              {duplicateMatch.foto && (
                <div style={{ marginBottom: 18 }}>
                  <img
                    src={duplicateMatch.foto}
                    alt={duplicateMatch.nombre}
                    style={{ width: "100%", height: 190, objectFit: "cover", borderRadius: 10, display: "block" }}
                  />
                </div>
              )}

              <div style={{ background: CREAM, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "14px 16px", marginBottom: 16, fontSize: 14, color: INK, lineHeight: 1.7 }}>
                <p style={{ margin: 0, fontWeight: 700 }}>{duplicateMatch.nombre}</p>
                <p style={{ margin: 0, color: MUTED }}>{duplicateMatch.bodega} · {duplicateMatch.anada}</p>
                <p style={{ margin: "8px 0 0" }}>Stock actual: <strong>{duplicateMatch.stock ?? 0}</strong></p>
                <p style={{ margin: 0 }}>Veces tomado: <strong>{duplicateMatch.vecesConsumido ?? 0}</strong></p>
                {/* UX-20 (D5): cantidad y precio solo aplican a "Lo tengo en
                    mi cava" — es la única intención que escribe sobre el
                    vino existente. Guardar y Probando no tocan stock ni precio. */}
                {intencion === "tengo" && (
                  <p style={{ margin: 0 }}>Cantidad a incorporar: <strong>{draft.stock ?? 0}</strong></p>
                )}
                {intencion === "tengo" && draft.precio !== "" && draft.precio != null && (
                  <p style={{ margin: "8px 0 0", paddingTop: 8, borderTop: `1px solid ${BORDER}` }}>
                    Precio pagado: <strong>${draft.precio}</strong>
                    <br />
                    <span style={{ color: MUTED, fontSize: 12.5 }}>Al agregarla, este será el precio que figure en tu ficha.</span>
                  </p>
                )}
              </div>

              {addToExistingError && (
                <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
                  {addToExistingError}
                </div>
              )}
            </>
          ) : isNew ? (
            <>
              <p style={{ margin: "0 0 14px", fontFamily: SERIF, fontSize: 17, color: BORDEAUX, fontWeight: 700, textAlign: "center" }}>
                Revisá los datos
              </p>

              {/* La foto usada para identificar (punto 3): visible y lo
                  bastante grande como para contrastarla con nombre/añada/etc.
                  sin agregar una segunda selección — es la misma foto que ya
                  va a quedar como foto del vino. Tocarla la amplía. */}
              {draft.foto && (
                <div style={{ marginBottom: 18 }}>
                  <img
                    src={draft.foto}
                    alt="Foto usada para identificar"
                    onClick={() => setShowPhotoZoom(true)}
                    style={{ width: "100%", height: 190, objectFit: "cover", borderRadius: 10, cursor: "zoom-in", display: "block" }}
                  />
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: MUTED, textAlign: "center" }}>
                    Foto usada para identificar · tocá para ampliar
                  </p>
                </div>
              )}

              <Field label="Nombre del vino">
                <input style={inputStyle} value={draft.nombre} onChange={(e) => update("nombre", e.target.value)} placeholder="Ej: Rutini Cabernet Malbec" />
              </Field>
              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Bodega">
                    <input style={inputStyle} value={draft.bodega} onChange={(e) => update("bodega", e.target.value)} placeholder="Ej: Rutini Wines" />
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Varietal">
                    <input style={inputStyle} value={draft.varietal} onChange={(e) => update("varietal", e.target.value)} placeholder="Ej: Malbec" />
                  </Field>
                </div>
              </div>
              <Field label="Añada">
                <input style={inputStyle} type="number" value={draft.anada} onChange={(e) => update("anada", e.target.value)} placeholder="Ej: 2020" />
              </Field>
              <Field label="Origen">
                <input style={inputStyle} value={draft.lugar || ""} onChange={(e) => updateOrigen(e.target.value)} placeholder="Ej: Gualtallary, Valle de Uco, Mendoza, Argentina" />
              </Field>
              <Field label="Maridaje sugerido (opcional)">
                <input style={inputStyle} value={draft.maridaje} onChange={(e) => update("maridaje", e.target.value)} placeholder="Ej: Carnes rojas, quesos curados" />
              </Field>

              {/* UX-20: decisión de intención — reemplaza al bloque "Tu
                  botella". Sin preselección (D3). Solo "Lo tengo en mi cava"
                  pide cantidad (mín. 1). El precio queda editable en las tres
                  intenciones (D7). "Lo estoy probando" ofrece la experiencia
                  opcional en esta misma pantalla (D4). */}
              <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 4 }}>
                <IntencionSelector
                  value={intencion}
                  onChange={(v) => {
                    setIntencion(v);
                    if (v === "tengo" && (Number(draft.stock) || 0) < 1) setStock(1);
                  }}
                />

                {intencion === "tengo" && (
                  <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
                    <div style={{ flex: 1 }}>
                      <Field label="Cantidad">
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <button
                            type="button"
                            onClick={() => setStock(Math.max(1, (draft.stock ?? 1) - 1))}
                            style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 18, cursor: "pointer", flexShrink: 0 }}
                          >
                            −
                          </button>
                          <input
                            style={{ ...inputStyle, textAlign: "center" }}
                            type="number"
                            min="1"
                            step="1"
                            value={draft.stock ?? 1}
                            onChange={(e) => setStock(e.target.value)}
                            onBlur={() => { if ((Number(draft.stock) || 0) < 1) setStock(1); }}
                          />
                          <button
                            type="button"
                            onClick={() => setStock((draft.stock ?? 0) + 1)}
                            style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 18, cursor: "pointer", flexShrink: 0 }}
                          >
                            +
                          </button>
                        </div>
                      </Field>
                    </div>
                    <div style={{ flex: 1 }}>
                      <Field label="Precio pagado (opcional)">
                        <input style={inputStyle} type="number" value={draft.precio} onChange={(e) => update("precio", e.target.value)} placeholder="Ej: 12000" />
                      </Field>
                    </div>
                  </div>
                )}

                {intencion === "probando" && (
                  <div style={{ marginTop: 16 }}>
                    <ExperienciaCampos
                      puntuacion={altaPuntuacion}
                      onPuntuacion={setAltaPuntuacion}
                      comida={altaComida}
                      onComida={setAltaComida}
                      comentario={altaComentario}
                      onComentario={setAltaComentario}
                    />
                  </div>
                )}

                {(intencion === "probando" || intencion === "guardar") && (
                  <div style={{ marginTop: intencion === "guardar" ? 16 : 0 }}>
                    <Field label="Precio pagado (opcional)">
                      <input style={inputStyle} type="number" value={draft.precio} onChange={(e) => update("precio", e.target.value)} placeholder="Ej: 12000" />
                    </Field>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{ width: 170, aspectRatio: "4 / 5", margin: "0 auto 18px", borderRadius: 10, overflow: "hidden", cursor: "pointer", border: `1px dashed ${GOLD}`, position: "relative" }}
              >
                {processingPhoto ? (
                  <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: CREAM }}>
                    <Loader2 size={22} color={MUTED} style={{ animation: "spin 0.8s linear infinite" }} />
                  </div>
                ) : draft.foto ? (
                  <img src={draft.foto} alt="Etiqueta" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, color: MUTED, background: CREAM }}>
                    <Camera size={26} strokeWidth={1.4} />
                    <span style={{ fontSize: 13 }}>Subir foto de la etiqueta</span>
                  </div>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhoto} style={{ display: "none" }} />
              </div>

              <Field label="Nombre del vino">
                <input style={inputStyle} value={draft.nombre} onChange={(e) => update("nombre", e.target.value)} placeholder="Ej: Rutini Cabernet Malbec" />
              </Field>
              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Bodega">
                    <input style={inputStyle} value={draft.bodega} onChange={(e) => update("bodega", e.target.value)} placeholder="Ej: Rutini Wines" />
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Varietal">
                    <input style={inputStyle} value={draft.varietal} onChange={(e) => update("varietal", e.target.value)} placeholder="Ej: Malbec" />
                  </Field>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Añada">
                    <input style={inputStyle} type="number" value={draft.anada} onChange={(e) => update("anada", e.target.value)} placeholder="Ej: 2020" />
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Precio de compra">
                    <input style={inputStyle} type="number" value={draft.precio} onChange={(e) => update("precio", e.target.value)} placeholder="Ej: 12000" />
                  </Field>
                </div>
              </div>
              <Field label="Maridaje sugerido">
                <input style={inputStyle} value={draft.maridaje} onChange={(e) => update("maridaje", e.target.value)} placeholder="Ej: Carnes rojas, quesos curados" />
              </Field>
              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Región">
                    <input style={inputStyle} value={draft.region || ""} onChange={(e) => update("region", e.target.value)} placeholder="Ej: Valle de Uco" />
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Lugar / localidad">
                    <input style={inputStyle} value={draft.lugar || ""} onChange={(e) => update("lugar", e.target.value)} placeholder="Ej: Gualtallary" />
                  </Field>
                </div>
              </div>
              <Field label="Stock (botellas)">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setStock((draft.stock ?? 0) - 1)}
                    style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 18, cursor: "pointer", flexShrink: 0 }}
                  >
                    −
                  </button>
                  <input
                    style={{ ...inputStyle, textAlign: "center" }}
                    type="number"
                    min="0"
                    step="1"
                    value={draft.stock ?? 0}
                    onChange={(e) => setStock(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setStock((draft.stock ?? 0) + 1)}
                    style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 18, cursor: "pointer", flexShrink: 0 }}
                  >
                    +
                  </button>
                </div>
              </Field>

              <button
                type="button"
                onClick={() => update("favorito", !draft.favorito)}
                style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer", padding: "4px 0 16px", color: draft.favorito ? DANGER : MUTED, fontSize: 13.5 }}
              >
                <Heart size={17} fill={draft.favorito ? DANGER : "none"} />
                {draft.favorito ? "Favorito" : "Marcar como favorito"}
              </button>
            </>
          )
          ) : (
            <div className="ux08-ficha">
              <div className="ux08-ficha-photo">
                {draft.foto ? (
                  <img
                    src={draft.foto}
                    alt={draft.nombre}
                    onClick={() => setShowPhotoZoom(true)}
                    style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 10, cursor: "zoom-in", display: "block" }}
                  />
                ) : (
                  <div style={{ width: "100%", aspectRatio: "4 / 5", borderRadius: 10, overflow: "hidden" }}>
                    <BottlePlaceholder />
                  </div>
                )}
              </div>

              <div className="ux08-ficha-info">
                {/* UX-11/12/13 (P1): error pequeño del toggle de favorito —
                    sin mensaje de éxito (el corazón cambiando ya alcanza),
                    solo esto ante un fallo. */}
                {favoritoError && (
                  <p style={{ margin: "0 0 8px", fontSize: 12.5, color: DANGER }}>{favoritoError}</p>
                )}
                <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 21, color: BORDEAUX, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  {draft.nombre}
                  {draft.favorito && <Heart size={16} fill={DANGER} color={DANGER} />}
                </h2>
                {(draft.bodega || draft.varietal) && (
                  <p style={{ margin: "4px 0 0", fontSize: 14.5, color: INK }}>
                    {[draft.bodega, draft.varietal].filter(Boolean).join(" · ")}
                  </p>
                )}
                {draft.anada && <p style={{ margin: "2px 0 0", fontSize: 13.5, color: MUTED }}>Añada {draft.anada}</p>}
                {draft.lugar && (
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED, display: "flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={12} /> {draft.lugar}
                  </p>
                )}

                <div style={{ borderTop: `1px solid ${BORDER}`, marginTop: 12, paddingTop: 10, display: "flex", flexDirection: "column", gap: 5 }}>
                  {experiencias && experienciasPuntuadas.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <StarRating value={experienciaPromedio} onChange={() => {}} size={16} readOnly />
                      <span style={{ fontSize: 13.5, color: INK }}>
                        {experienciaPromedio.toFixed(1).replace(".", ",")} ·{" "}
                        {experienciasPuntuadas.length === 1 ? "1 experiencia puntuada" : `${experienciasPuntuadas.length} experiencias puntuadas`}
                      </span>
                    </div>
                  )}
                  {experiencias && experiencias.length > 0 && (
                    <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                      Tomado {experiencias.length} {experiencias.length === 1 ? "vez" : "veces"}
                    </p>
                  )}
                  {/* UX-08C.1: estado de stock + "+ Agregar botella" siempre
                      juntos, siempre disponible sin importar el stock actual
                      — AGREGAR (adquirir/incorporar) es una acción separada
                      de ABRIR (consumir), nunca depende de tener stock. */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                      {(draft.stock ?? 0) === 0
                        ? "Sin botellas disponibles"
                        : (draft.stock ?? 0) === 1
                        ? "1 botella disponible"
                        : `${draft.stock ?? 0} botellas disponibles`}
                    </p>
                    {isAuthor && (
                      <button
                        onClick={() => { setAgregarBotellaError(null); setShowAgregarBotellaDialog(true); }}
                        style={{ background: "none", border: "none", color: BORDEAUX, textDecoration: "underline", cursor: "pointer", fontSize: 13, padding: 0, fontWeight: 600, whiteSpace: "nowrap" }}
                      >
                        + Agregar botella
                      </button>
                    )}
                  </div>
                  {draft.precio != null && draft.precio !== "" && (
                    <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                      Precio pagado: ${Number(draft.precio).toLocaleString("es-AR")}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---- 7.4-B4: reserva para una ocasión especial ---- */}
          {!isNew && isAuthor && !showEditForm && reservaEstado === "reservado" && (
            <div data-testid="ficha-reserva" style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 4 }}>
              <div style={{ background: CREAM, border: `1px solid ${GOLD}`, borderRadius: 10, padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: BORDEAUX }}>Reservado para una ocasión especial</p>
                  <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>No lo incluimos en «Elegir de mi cava» mientras esté reservado.</p>
                </div>
                <button disabled={quitandoReserva} onClick={handleQuitarReserva} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${BORDEAUX}`, background: "none", color: BORDEAUX, cursor: quitandoReserva ? "default" : "pointer", fontSize: 13.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  {quitandoReserva && <Loader2 size={14} style={{ animation: "spin 0.8s linear infinite" }} />} Quitar la reserva
                </button>
              </div>
              {reservaError && (
                <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13, marginTop: 8 }}>{reservaError}</div>
              )}
            </div>
          )}

          {/* ---- Etapa 5: Abrir una botella ---- */}
          {/* UX-08C: visible solo en la ficha de consulta, ya no en el
              formulario de edición. UX-08C.1: con stock = 0 el bloque
              desaparece por completo (ya no se muestra deshabilitado) — el
              estado sin stock y la reposición quedan explicados arriba, en
              el resumen. Se mantiene igual cuando hay un `abrirResultado`
              pendiente de responder, aunque la apertura haya dejado el
              stock en 0 (para no cortar ese paso a mitad de camino). */}
          {!isNew && isAuthor && !showEditForm && !showProbeForm && (abrirResultado || (draft.stock ?? 0) > 0) && (
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 4 }}>
              {abrirResultado ? (
                abrirResultado.error ? (
                  <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "10px 12px", borderRadius: 8, fontSize: 13 }}>{abrirResultado.error}</div>
                ) : showExperienciaForm ? (
                  <div style={{ background: CREAM, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 14 }}>
                    <Field label="Puntuación de esta experiencia">
                      <StarRating value={expPuntuacion} onChange={setExpPuntuacion} size={24} />
                    </Field>
                    <Field label="¿Con qué lo acompañaste?">
                      <input style={inputStyle} value={expComida} onChange={(e) => setExpComida(e.target.value)} placeholder="Ej. asado, pastas, quesos..." />
                    </Field>
                    <Field label="Algo que quieras recordar">
                      <textarea style={{ ...inputStyle, minHeight: 60, resize: "vertical", fontFamily: SANS }} value={expComentario} onChange={(e) => setExpComentario(e.target.value)} />
                    </Field>
                    <button disabled={savingExperiencia} onClick={handleGuardarExperienciaInicial} style={{ width: "100%", padding: "10px 0", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, fontWeight: 600, cursor: "pointer", fontSize: 14 }}>
                      {savingExperiencia ? "Guardando..." : "Guardar experiencia"}
                    </button>
                  </div>
                ) : (
                  <div style={{ textAlign: "center", background: CREAM, border: `1px solid ${GOLD}`, borderRadius: 10, padding: "16px 14px" }}>
                    <p style={{ margin: "0 0 4px", fontSize: 14.5, fontWeight: 700, color: BORDEAUX }}>🍷 Botella registrada</p>
                    <p style={{ margin: "0 0 14px", fontSize: 13, color: MUTED }}>
                      {abrirResultado.stock > 0 ? `Te quedan ${abrirResultado.stock} botella${abrirResultado.stock === 1 ? "" : "s"}.` : "Ya no te quedan botellas de este vino."}
                    </p>
                    <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                      <button onClick={() => setAbrirResultado(null)} style={{ padding: "9px 14px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: "pointer", fontSize: 13.5 }}>Ahora no</button>
                      <button onClick={() => setShowExperienciaForm(true)} style={{ padding: "9px 16px", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}>Contar cómo estuvo</button>
                    </div>
                  </div>
                )
              ) : (
                // UX-08C.1: este bloque solo se renderiza cuando stock > 0
                // (ver condición del bloque completo más arriba), así que el
                // botón ya no necesita su variante deshabilitada/sin-stock.
                <button
                  disabled={abriendo}
                  onClick={() => setConfirmAbrir(true)}
                  style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "13px 0", borderRadius: 10, border: "none", background: GOLD, color: BORDEAUX_DARK, fontWeight: 700, fontSize: 15, cursor: abriendo ? "default" : "pointer" }}
                >
                  {abriendo ? <Loader2 size={17} style={{ animation: "spin 0.8s linear infinite" }} /> : <Wine size={18} />}
                  Abrir una botella
                </button>
              )}
            </div>
          )}

          {/* ---- UX-20 (D6): "Probé este vino" ----
              Acción secundaria para registrar una experiencia SIN stock —
              nunca toca wine_privado. Disponible con stock 0 y con stock > 0.
              Con stock, "Abrir una botella" (arriba) conserva la jerarquía
              principal. Se oculta mientras "Abrir" tiene un resultado
              pendiente, para no mezclar los dos caminos. El consumo se crea
              recién al confirmar "Guardar experiencia". */}
          {!isNew && isAuthor && !showEditForm && !abrirResultado && (() => {
            const abrirVisible = !showProbeForm && (draft.stock ?? 0) > 0;
            return (
              <div style={abrirVisible ? { marginTop: 10 } : { borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 4 }}>
                {showProbeForm ? (
                  <div style={{ background: CREAM, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 14 }}>
                    <ExperienciaCampos
                      puntuacion={probePuntuacion}
                      onPuntuacion={setProbePuntuacion}
                      comida={probeComida}
                      onComida={setProbeComida}
                      comentario={probeComentario}
                      onComentario={setProbeComentario}
                    />
                    {probeError && (
                      <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
                        {probeError}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 10 }}>
                      <button
                        disabled={savingProbe}
                        onClick={closeProbeForm}
                        style={{ flex: 1, minHeight: 44, borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: savingProbe ? "default" : "pointer", fontSize: 14 }}
                      >
                        Cancelar
                      </button>
                      <button
                        disabled={savingProbe}
                        onClick={handleProbeSave}
                        style={{ flex: 1, minHeight: 44, borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, fontWeight: 600, cursor: savingProbe ? "default" : "pointer", fontSize: 14, opacity: savingProbe ? 0.7 : 1 }}
                      >
                        {savingProbe ? "Guardando..." : "Guardar experiencia"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => { setProbeError(null); setShowProbeForm(true); }}
                    style={{ width: "100%", minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 10, border: `1px solid ${BORDEAUX}`, background: "none", color: BORDEAUX, fontWeight: 600, fontSize: 14, cursor: "pointer" }}
                  >
                    Probé este vino
                  </button>
                )}
              </div>
            );
          })()}

          {/* UX-08: la puntuación general (ratings) ya no forma parte de la
              UX, ni en el alta ni en la edición — se eliminó del render por
              completo (no se oculta detrás de ninguna opción). ratings,
              handleRate/onRate y la tabla en Supabase quedan intactos, solo
              dejaron de tener un punto de escritura/lectura visible acá. */}

          {/* UX-08: "información complementaria" (maridaje) solo se muestra
              como texto en la ficha de consulta — en edición ya existe el
              campo Maridaje dentro del formulario, mostrarlo dos veces sería
              redundante. */}
          {!isNew && !showEditForm && draft.maridaje && (
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 16 }}>
              <h3 style={{ fontFamily: SERIF, fontSize: 15, color: INK, margin: "0 0 8px" }}>Maridaje sugerido</h3>
              <p style={{ margin: 0, fontSize: 14, color: INK }}>{draft.maridaje}</p>
            </div>
          )}

          {/* ---- Etapa 5: Tus experiencias ---- */}
          {!isNew && (
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 16 }}>
              <h3 style={{ fontFamily: SERIF, fontSize: 15, color: INK, margin: "0 0 10px" }}>Tus experiencias</h3>
              {/* UX-08C.1: "Tus experiencias" vuelve a ser puramente
                  historial — AGREGAR (stock) vive en el resumen, ABRIR
                  (consumir) vive en su propio bloque de arriba. Sin ningún
                  CTA acá, para no confundir "incorporar" con "consumir". */}
              {experiencias === null ? (
                <div style={{ display: "flex", justifyContent: "center", padding: "10px 0" }}>
                  <Loader2 size={18} color={MUTED} style={{ animation: "spin 0.8s linear infinite" }} />
                </div>
              ) : experiencias.length === 0 ? (
                // UX-20 (D2): copy que no presupone abrir una botella —
                // vale con o sin stock.
                <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>Todavía no registraste ninguna experiencia con este vino.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {experiencias.map((exp) => (
                    <ExperienceRow key={exp.id} exp={exp} onSave={handleSaveExperienciaEdit} />
                  ))}
                </div>
              )}
            </div>
          )}
          </>
          )}
        </div>

        {entryMode === "manual" && showEditForm && (
        <div style={{ padding: "16px 20px", borderTop: `1px solid ${BORDER}`, display: "flex", flexDirection: "column", gap: 12 }}>
          {/* UX-11/12/13 (P0): error de Guardar/Eliminar, visible acá dentro
              del modal — nunca cierra nada, siempre permite reintentar sin
              perder el draft. Reemplaza al banner global como feedback
              principal para estas dos acciones, que ocurren con el modal
              abierto y por lo tanto lo tapan (zIndex 50). */}
          {submitError && (
            <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13 }}>
              {submitError}
            </div>
          )}
          {deleteError && (
            <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13 }}>
              {deleteError}
            </div>
          )}
          {isNew && duplicateMatch ? (
            // UX-19: en la pantalla "Ya está en tu cava" las acciones
            // reemplazan a Cancelar/Guardar — no se muestra Eliminar (es un
            // alta nueva, todavía no hay nada guardado de este intento).
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                disabled={addingToExisting}
                onClick={handleAddToExisting}
                style={{ padding: "11px 0", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, cursor: addingToExisting ? "not-allowed" : "pointer", fontSize: 14, fontWeight: 600, opacity: addingToExisting ? 0.7 : 1 }}
              >
                {/* UX-20 (D5): la acción principal depende de la intención.
                    "Tengo" conserva el comportamiento y copy de UX-19. */}
                {intencion === "guardar"
                  ? "Ver este vino"
                  : intencion === "probando"
                  ? (addingToExisting ? "Registrando..." : "Registrar en este vino")
                  : (addingToExisting ? "Agregando..." : "Agregar a este vino")}
              </button>
              <button
                disabled={addingToExisting}
                onClick={handleSaveAsNew}
                style={{ padding: "11px 0", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: addingToExisting ? "not-allowed" : "pointer", fontSize: 14 }}
              >
                Guardar como otro vino
              </button>
            </div>
          ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              {!isNew && isAuthor && (
                <button onClick={() => { setDeleteError(null); setShowDeleteConfirm(true); }} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: DANGER, cursor: "pointer", fontSize: 14, padding: "8px 4px" }}>
                  <Trash2 size={16} /> Eliminar
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              {/* UX-08: para un vino existente, Cancelar ya no cierra el modal
                  — descarta los cambios y vuelve a la ficha de consulta. El
                  alta (isNew) sigue cerrando todo con onCancel, sin cambios. */}
              <button onClick={isNew ? onCancel : handleCancelEdit} style={{ padding: "10px 18px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: "pointer", fontSize: 14 }}>
                Cancelar
              </button>
              <button
                disabled={isAuthor && !canSave}
                onClick={handleSubmit}
                style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: !isAuthor || canSave ? BORDEAUX : BORDER, color: !isAuthor || canSave ? CREAM : MUTED, cursor: !isAuthor || canSave ? "pointer" : "not-allowed", fontSize: 14, fontWeight: 600 }}
              >
                {saving ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
          )}
        </div>
        )}
      </div>

      {confirmAbrir && (
        <ConfirmDialog
          message={`¿Abrís una botella?\nTenés ${draft.stock} — te ${draft.stock - 1 === 1 ? "quedará 1 botella" : `quedarán ${draft.stock - 1} botellas`}.`}
          confirmLabel="Abrir"
          onConfirm={handleAbrirConfirm}
          onCancel={() => setConfirmAbrir(false)}
        />
      )}

      {showDeleteConfirm && (
        <ConfirmDialog
          message={"¿Eliminar este vino de Mi Cava?\nTambién se eliminará el historial asociado a este vino. Esta acción no se puede deshacer."}
          confirmLabel={deleting ? "Eliminando..." : "Eliminar"}
          danger
          confirming={deleting}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}

      {/* UX-08C.1: selector de cantidad para "+ Agregar botella" — acción de
          incorporar stock, separada de "Abrir una botella" (consumir). */}
      {showAgregarBotellaDialog && (
        <AgregarBotellaDialog
          cantidad={cantidadAgregar}
          onChangeCantidad={setCantidadAgregar}
          saving={agregandoBotella}
          error={agregarBotellaError}
          onConfirm={() => handleAgregarBotellaClick(cantidadAgregar)}
          onCancel={() => { setShowAgregarBotellaDialog(false); setCantidadAgregar(1); setAgregarBotellaError(null); }}
        />
      )}

      {showPhotoSourceSheet && (
        <PhotoSourceSheet
          onCamera={() => { setShowPhotoSourceSheet(false); cameraInputRef.current?.click(); }}
          onGallery={() => { setShowPhotoSourceSheet(false); galleryInputRef.current?.click(); }}
          onCancel={() => setShowPhotoSourceSheet(false)}
        />
      )}

      {showPhotoZoom && draft.foto && (
        <div
          onClick={(e) => { e.stopPropagation(); setShowPhotoZoom(false); }}
          style={{ position: "fixed", inset: 0, background: "rgba(20,14,10,0.92)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90, padding: 20, cursor: "zoom-out" }}
        >
          <img
            src={draft.foto}
            alt="Foto ampliada"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 6, cursor: "default" }}
          />
          <button
            onClick={(e) => { e.stopPropagation(); setShowPhotoZoom(false); }}
            style={{ position: "absolute", top: 18, right: 18, background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 999, width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", cursor: "pointer" }}
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg) } }
        .ux08-ficha { display: flex; flex-direction: column; gap: 16px; }
        .ux08-ficha-photo { width: 100%; max-width: 260px; margin: 0 auto; }
        @media (min-width: 680px) {
          .ux08-ficha { flex-direction: row; align-items: flex-start; gap: 24px; }
          .ux08-ficha-photo { flex: 0 0 220px; max-width: none; margin: 0; }
          .ux08-ficha-info { flex: 1; min-width: 0; }
        }
      `}</style>
    </div>
  );
}

// ---------- Selector de fuente de foto (Sacar foto / Elegir de la galería) ----------
function PhotoSourceSheet({ onCamera, onGallery, onCancel }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 80 }} onClick={onCancel}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: CARD_BG, borderRadius: "16px 16px 0 0", width: "100%", maxWidth: 480, padding: "20px 20px 28px", boxShadow: "0 -10px 40px rgba(43,33,28,0.3)" }}
      >
        <p style={{ margin: "0 0 14px", fontFamily: SERIF, fontSize: 16, color: BORDEAUX, fontWeight: 700, textAlign: "center" }}>
          ¿Cómo querés agregar la foto?
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            onClick={onCamera}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "15px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 15, fontWeight: 600, cursor: "pointer" }}
          >
            <Camera size={18} /> Sacar foto
          </button>
          <button
            onClick={onGallery}
            style={{ padding: "15px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "#FFFDFA", color: INK, fontSize: 15, fontWeight: 600, cursor: "pointer" }}
          >
            Elegir de la galería
          </button>
          <button
            onClick={onCancel}
            style={{ padding: "13px 0", borderRadius: 10, border: "none", background: "none", color: MUTED, fontSize: 14, cursor: "pointer" }}
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Confirmación genérica ----------
// UX-11/12/13: `confirming` es opcional (default false) — cuando el llamador
// lo pasa en true, deshabilita ambos botones y el cierre por click en el
// fondo, para impedir una segunda confirmación mientras la primera sigue en
// vuelo (hoy lo usa "Eliminar vino"; "Abrir una botella" no lo necesita
// porque cierra el diálogo de forma sincrónica antes de llamar a la API, sin
// cambios ahí).
function ConfirmDialog({ message, confirmLabel = "Confirmar", danger = false, confirming = false, onConfirm, onCancel }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 70 }} onClick={confirming ? undefined : onCancel}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: CARD_BG, borderRadius: 14, padding: 24, maxWidth: 360, width: "100%", boxShadow: "0 20px 60px rgba(43,33,28,0.35)" }}>
        <p style={{ color: INK, fontSize: 14.5, lineHeight: 1.6, margin: "0 0 20px", whiteSpace: "pre-line" }}>{message}</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button disabled={confirming} onClick={onCancel} style={{ padding: "9px 16px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: confirming ? "default" : "pointer", fontSize: 14 }}>
            Cancelar
          </button>
          <button disabled={confirming} onClick={onConfirm} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: danger ? DANGER : BORDEAUX, color: CREAM, cursor: confirming ? "default" : "pointer", fontSize: 14, fontWeight: 600 }}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// UX-08C.1: "¿Cuántas botellas querés agregar?" — stepper simple con mínimo 1,
// usado exclusivamente por AGREGAR (incorporar stock), nunca por ABRIR.
function AgregarBotellaDialog({ cantidad, onChangeCantidad, saving, error, onConfirm, onCancel }) {
  const dec = () => onChangeCantidad(Math.max(1, cantidad - 1));
  const inc = () => onChangeCantidad(cantidad + 1);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 70 }} onClick={onCancel}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: CARD_BG, borderRadius: 14, padding: 24, maxWidth: 360, width: "100%", boxShadow: "0 20px 60px rgba(43,33,28,0.35)" }}>
        <p style={{ color: INK, fontSize: 14.5, lineHeight: 1.6, margin: "0 0 18px" }}>¿Cuántas botellas querés agregar?</p>
        {/* UX-11/12/13: error dentro del propio diálogo — este modal se
            dibuja por encima de todo lo demás (zIndex 70), así que es el
            único lugar donde un fallo acá puede llegar a verse de verdad. */}
        {error && (
          <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "9px 12px", borderRadius: 8, fontSize: 13, marginBottom: 16 }}>
            {error}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, marginBottom: 22 }}>
          <button
            onClick={dec}
            disabled={cantidad <= 1}
            style={{ width: 38, height: 38, borderRadius: 999, border: `1px solid ${BORDER}`, background: "none", color: cantidad <= 1 ? MUTED : INK, cursor: cantidad <= 1 ? "default" : "pointer", fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}
            aria-label="Restar"
          >
            −
          </button>
          <span style={{ fontSize: 22, fontWeight: 700, color: INK, minWidth: 32, textAlign: "center" }}>{cantidad}</span>
          <button
            onClick={inc}
            style={{ width: 38, height: 38, borderRadius: 999, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: "pointer", fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}
            aria-label="Sumar"
          >
            +
          </button>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button onClick={onCancel} style={{ padding: "9px 16px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: "pointer", fontSize: 14 }}>
            Cancelar
          </button>
          <button disabled={saving} onClick={onConfirm} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, cursor: saving ? "default" : "pointer", fontSize: 14, fontWeight: 600 }}>
            {saving ? "Agregando..." : "Agregar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- UX-20: selector de intención del alta ----------
// Tres opciones excluyentes, sin preselección (D3). Targets táctiles de
// 48px de alto, apilados a ancho completo (mobile-first).
const INTENCIONES = [
  { value: "probando", label: "Lo estoy probando" },
  { value: "tengo", label: "Lo tengo en mi cava" },
  { value: "guardar", label: "Solo quiero guardarlo" },
];

function IntencionSelector({ value, onChange }) {
  return (
    <div role="radiogroup" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {INTENCIONES.map((op) => {
        const selected = value === op.value;
        return (
          <button
            key={op.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(op.value)}
            style={{
              minHeight: 48,
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "0 14px",
              borderRadius: 10,
              border: `1px solid ${selected ? BORDEAUX : BORDER}`,
              background: selected ? CREAM : "#FFFDFA",
              color: selected ? BORDEAUX : INK,
              fontWeight: selected ? 700 : 500,
              fontSize: 14.5,
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                border: `2px solid ${selected ? BORDEAUX : BORDER}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {selected && <span style={{ width: 8, height: 8, borderRadius: 999, background: BORDEAUX }} />}
            </span>
            {op.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------- UX-20: campos de una experiencia (puntuación, comida, comentario) ----------
// Mismos campos, labels y placeholders que el formulario de experiencia de
// "Abrir una botella" / ExperienceRow. Lo usan el alta "Lo estoy probando"
// y "Probé este vino" — sin el copy de "Botella registrada / Te quedan N".
function ExperienciaCampos({ puntuacion, onPuntuacion, comida, onComida, comentario, onComentario }) {
  return (
    <>
      <Field label="Puntuación de esta experiencia">
        <StarRating value={puntuacion} onChange={onPuntuacion} size={24} />
      </Field>
      <Field label="¿Con qué lo acompañaste?">
        <input style={inputStyle} value={comida} onChange={(e) => onComida(e.target.value)} placeholder="Ej. asado, pastas, quesos..." />
      </Field>
      <Field label="Algo que quieras recordar">
        <textarea style={{ ...inputStyle, minHeight: 60, resize: "vertical", fontFamily: SANS }} value={comentario} onChange={(e) => onComentario(e.target.value)} />
      </Field>
    </>
  );
}

// ---------- Una experiencia (fila dentro de "Tus experiencias") ----------
function ExperienceRow({ exp, onSave }) {
  const [editing, setEditing] = useState(false);
  const [puntuacion, setPuntuacion] = useState(exp.puntuacion || 0);
  const [comida, setComida] = useState(exp.comida || "");
  const [comentario, setComentario] = useState(exp.comentario || "");
  const [saving, setSaving] = useState(false);
  // UX-11/12/13 (P0): antes se salía de edición incondicionalmente, incluso
  // si `onSave` fallaba — descartando en silencio lo recién escrito. Ahora
  // solo se sale de edición ante éxito confirmado; ante error, se preserva
  // puntuación/comida/comentario tal como están (ya viven en este estado
  // local, no hace falta tocarlos) y se muestra el motivo para reintentar.
  const [error, setError] = useState(null);

  const isEmpty = !exp.puntuacion && !exp.comida && !exp.comentario;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const result = await onSave(exp.id, { puntuacion: puntuacion > 0 ? puntuacion : null, comida: comida.trim() || null, comentario: comentario.trim() || null });
    setSaving(false);
    if (result?.ok) {
      setEditing(false);
    } else {
      setError(result?.error || "No se pudo guardar. Probá de nuevo.");
    }
  };

  if (editing) {
    return (
      <div style={{ padding: "10px 12px", border: `1px solid ${GOLD}`, borderRadius: 10, background: CREAM }}>
        <Field label="Puntuación de esta experiencia">
          <StarRating value={puntuacion} onChange={setPuntuacion} size={22} />
        </Field>
        <Field label="¿Con qué lo acompañaste?">
          <input style={inputStyle} value={comida} onChange={(e) => setComida(e.target.value)} placeholder="Ej. asado, pastas, quesos..." />
        </Field>
        <Field label="Algo que quieras recordar">
          <textarea style={{ ...inputStyle, minHeight: 60, resize: "vertical", fontFamily: SANS }} value={comentario} onChange={(e) => setComentario(e.target.value)} />
        </Field>
        {error && (
          <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "8px 10px", borderRadius: 8, fontSize: 12.5, marginBottom: 12 }}>
            {error}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={() => { setError(null); setEditing(false); }} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: INK, cursor: "pointer", fontSize: 13 }}>
            Cancelar
          </button>
          <button disabled={saving} onClick={handleSave} style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: "10px 12px", border: `1px solid ${BORDER}`, borderRadius: 10, background: "#FFFDFA" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: isEmpty ? 0 : 4 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: MUTED }}>
          <span>{formatFecha(exp.fecha)}</span>
          {exp.puntuacion && <StarRating value={exp.puntuacion} onChange={() => {}} size={13} readOnly />}
        </div>
        <button
          onClick={() => {
            // Fix: `puntuacion`/`comida`/`comentario` solo se inicializan
            // una vez, en el mount (useState). Si esta fila se montó antes
            // de que los datos reales llegaran (p. ej. justo después de
            // "Abrir una botella", cuando el consumo todavía existe vacío y
            // "Contar cómo estuvo" lo completa un instante después sin que
            // este componente se desmonte — misma key=exp.id, React reusa
            // la instancia), el estado local queda stale aunque `exp` ya
            // esté actualizado. Resincronizar acá, justo antes de editar,
            // garantiza que el formulario siempre parte del dato vigente.
            setPuntuacion(exp.puntuacion || 0);
            setComida(exp.comida || "");
            setComentario(exp.comentario || "");
            setEditing(true);
          }}
          style={{ background: "none", border: "none", color: BORDEAUX, textDecoration: "underline", cursor: "pointer", fontSize: 12, padding: 0, flexShrink: 0 }}
        >
          {isEmpty ? "Completar experiencia" : "Editar"}
        </button>
      </div>
      {exp.comida && <p style={{ margin: "4px 0 0", fontSize: 13.5, color: INK, fontWeight: 600 }}>{exp.comida}</p>}
      {exp.comentario && <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED, fontStyle: "italic" }}>"{exp.comentario}"</p>}
    </div>
  );
}

const ROLE_LABEL = { admin: "Admin", editor: "Editor", viewer: "Viewer" };

// ---------- Panel de administración (solo ADMIN) ----------
function AdminPanel({ myUserId, accessToken, onClose }) {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState(null);
  const [pendingChange, setPendingChange] = useState(null); // { id, nombre, from, to }
  const [saving, setSaving] = useState(false);

  const [requests, setRequests] = useState(null);
  const [reqError, setReqError] = useState(null);
  const [reqActionId, setReqActionId] = useState(null);

  const loadUsers = async () => {
    setError(null);
    const { data, error } = await supabase.rpc("admin_list_users");
    if (error) {
      setError(error.message);
      return;
    }
    setUsers(data || []);
  };

  const loadRequests = async () => {
    setReqError(null);
    const { data, error } = await supabase
      .from("access_requests")
      .select("id, nombre, email, status, created_at")
      .order("created_at", { ascending: false });
    if (error) {
      setReqError(error.message);
      return;
    }
    setRequests(data || []);
  };

  useEffect(() => {
    loadUsers();
    loadRequests();
  }, []);

  const applyChange = async () => {
    if (!pendingChange) return;
    setSaving(true);
    const { error } = await supabase.rpc("admin_set_role", {
      target_id: pendingChange.id,
      new_role: pendingChange.to,
    });
    setSaving(false);
    setPendingChange(null);
    if (error) {
      setError(error.message);
      return;
    }
    await loadUsers();
  };

  const approveRequest = async (r) => {
    setReqActionId(r.id);
    setReqError(null);
    try {
      const resp = await fetch("/api/invite-approved-user", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ request_id: r.id }),
      });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result.error || "No se pudo aprobar la solicitud");
      await loadRequests();
    } catch (err) {
      setReqError(err.message || "No se pudo aprobar la solicitud");
    } finally {
      setReqActionId(null);
    }
  };

  const rejectRequest = async (r) => {
    setReqActionId(r.id);
    setReqError(null);
    const { error } = await supabase.from("access_requests").update({ status: "rejected", updated_at: new Date().toISOString() }).eq("id", r.id);
    setReqActionId(null);
    if (error) {
      setReqError(error.message);
      return;
    }
    await loadRequests();
  };

  const pendingRequests = (requests || []).filter((r) => r.status === "pending");
  const otherRequests = (requests || []).filter((r) => r.status !== "pending");
  const STATUS_LABEL = { pending: "Pendiente", approved: "Aprobada", rejected: "Rechazada" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 60 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: CARD_BG, borderRadius: 14, width: "100%", maxWidth: 560, maxHeight: "85vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(43,33,28,0.35)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px", borderBottom: `1px solid ${BORDER}` }}>
          <h2 style={{ margin: 0, fontFamily: SERIF, fontSize: 22, color: BORDEAUX, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <Shield size={19} /> Administración
          </h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 4 }} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: 20 }}>
          <h3 style={{ fontFamily: SERIF, fontSize: 16, color: INK, margin: "0 0 12px" }}>Usuarios</h3>

          {error && (
            <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
              {error}
            </div>
          )}

          {users === null ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "30px 0", color: MUTED }}>
              <Loader2 size={22} style={{ animation: "spin 0.8s linear infinite" }} />
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {users.map((u) => (
                <div
                  key={u.id}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", border: `1px solid ${BORDER}`, borderRadius: 10, background: "#FFFDFA" }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, color: INK, fontWeight: 600 }}>
                      {u.nombre} {u.id === myUserId && <span style={{ color: MUTED, fontWeight: 400 }}>(vos)</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.email}</div>
                  </div>
                  <select
                    value={u.role}
                    disabled={u.id === myUserId}
                    onChange={(e) => setPendingChange({ id: u.id, nombre: u.nombre, from: u.role, to: e.target.value })}
                    style={{ ...inputStyle, width: "auto", padding: "7px 10px", fontSize: 13.5, cursor: u.id === myUserId ? "not-allowed" : "pointer", opacity: u.id === myUserId ? 0.6 : 1 }}
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          <p style={{ color: MUTED, fontSize: 12.5, marginTop: 14 }}>
            No podés cambiar tu propio rol — pedile a otro administrador que lo haga.
          </p>

          <h3 style={{ fontFamily: SERIF, fontSize: 16, color: INK, margin: "24px 0 12px", paddingTop: 16, borderTop: `1px solid ${BORDER}` }}>
            Solicitudes de acceso {pendingRequests.length > 0 && `(${pendingRequests.length})`}
          </h3>

          {reqError && (
            <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
              {reqError}
            </div>
          )}

          {requests === null ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "20px 0", color: MUTED }}>
              <Loader2 size={20} style={{ animation: "spin 0.8s linear infinite" }} />
            </div>
          ) : requests.length === 0 ? (
            <p style={{ color: MUTED, fontSize: 13 }}>No hay solicitudes todavía.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[...pendingRequests, ...otherRequests].map((r) => (
                <div key={r.id} style={{ padding: "10px 12px", border: `1px solid ${BORDER}`, borderRadius: 10, background: "#FFFDFA" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, color: INK, fontWeight: 600 }}>{r.nombre}</div>
                      <div style={{ fontSize: 12.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.email}</div>
                      <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>
                        {new Date(r.created_at).toLocaleDateString("es-AR")} · {STATUS_LABEL[r.status]}
                      </div>
                    </div>
                    {r.status === "pending" && (
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <button
                          disabled={reqActionId === r.id}
                          onClick={() => approveRequest(r)}
                          style={{ padding: "7px 12px", borderRadius: 8, border: "none", background: BORDEAUX, color: CREAM, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}
                        >
                          {reqActionId === r.id ? "..." : "Aprobar"}
                        </button>
                        <button
                          disabled={reqActionId === r.id}
                          onClick={() => rejectRequest(r)}
                          style={{ padding: "7px 12px", borderRadius: 8, border: `1px solid ${BORDER}`, background: "none", color: DANGER, fontSize: 12.5, cursor: "pointer" }}
                        >
                          Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {pendingChange && (
        <ConfirmDialog
          message={`¿Confirmás cambiar a ${pendingChange.nombre} de ${ROLE_LABEL[pendingChange.from]} a ${ROLE_LABEL[pendingChange.to]}?`}
          onConfirm={applyChange}
          onCancel={() => setPendingChange(null)}
        />
      )}
      {saving && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(43,33,28,0.3)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 80 }}>
          <Loader2 size={26} color="#fff" style={{ animation: "spin 0.8s linear infinite" }} />
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  );
}

function WineCard({ wine, onClick, clickable }) {
  // UX-21: apertura por teclado (Enter / Espacio). Sin cambios visuales: el
  // foco solo se marca con :focus-visible (ver UX21_CSS).
  const onKeyDown = (e) => {
    if (!clickable) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick();
    }
  };
  // UX-08: la puntuación visible de la tarjeta deja de leer `ratings` y pasa
  // a usar el promedio derivado de consumos.puntuacion (mismo cálculo que
  // en la ficha de WineModal, ya resuelto en loadWines).
  const avg = wine.experienciaPromedio;
  const count = wine.experienciasPuntuadas || 0;
  return (
    <div
      className="ux21-card"
      onClick={clickable ? onClick : undefined}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? wine.nombre : undefined}
      onKeyDown={onKeyDown}
      style={{ background: CARD_BG, borderRadius: 12, border: `1px solid ${BORDER}`, overflow: "hidden", cursor: clickable ? "pointer" : "default", transition: "box-shadow 0.15s ease, border-color 0.15s ease", display: "flex", flexDirection: "column" }}
      onMouseEnter={(e) => {
        if (!clickable) return;
        e.currentTarget.style.boxShadow = "0 8px 20px rgba(74,20,32,0.12)";
        e.currentTarget.style.borderColor = GOLD;
      }}
      onMouseLeave={(e) => {
        if (!clickable) return;
        e.currentTarget.style.boxShadow = "none";
        e.currentTarget.style.borderColor = BORDER;
      }}
    >
      <div style={{ padding: "16px 16px 0" }}>
        <div style={{ width: "62%", margin: "0 auto", aspectRatio: "4 / 5", borderRadius: 8, overflow: "hidden", border: `1px solid ${BORDER}`, boxShadow: "0 3px 10px rgba(74,20,32,0.08)", position: "relative" }}>
          {wine.foto ? <img src={wine.foto} alt={wine.nombre} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <BottlePlaceholder />}
          {/* UX-20 (D1) / UX-21: mismo estado y estilo que antes, ahora
              compartido con las vistas compactas vía estadoVino(). */}
          <EstadoBadge wine={wine} style={{ position: "absolute", top: 6, right: 6 }} />
        </div>
      </div>
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        <div>
          <h3 style={{ margin: 0, fontFamily: SERIF, fontSize: 17, color: INK, lineHeight: 1.25, display: "flex", alignItems: "center", gap: 6 }}>
            {wine.nombre}
            {wine.favorito && <Heart size={14} fill={DANGER} color={DANGER} />}
          </h3>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED }}>
            {[wine.bodega, wine.varietal].filter(Boolean).join(" · ") || "Sin datos de bodega"}
            {wine.anada ? ` · ${wine.anada}` : ""}
          </p>
          {(wine.region || wine.lugar) && (
            <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED, display: "flex", alignItems: "center", gap: 4 }}>
              <MapPin size={11} />
              {[wine.region, wine.lugar].filter(Boolean).join(" · ")}
            </p>
          )}
          {(wine.vecesConsumido ?? 0) > 0 && (
            <p style={{ margin: "2px 0 0", fontSize: 11.5, color: MUTED }}>Tomado {wine.vecesConsumido} {wine.vecesConsumido === 1 ? "vez" : "veces"}</p>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: MUTED }}>
          {wine.maridaje && (
            <>
              <UtensilsCrossed size={12} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{wine.maridaje}</span>
            </>
          )}
        </div>
        <div style={{ marginTop: "auto", display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {/* UX-08: sin experiencias puntuadas no se muestra nada (ni
                estrellas vacías ni "0") — antes siempre se renderizaba la
                fila de estrellas aunque no hubiera ninguna puntuación. */}
            {count > 0 && (
              <>
                <StarRating value={avg} onChange={() => {}} size={15} readOnly />
                <span style={{ fontSize: 11.5, color: MUTED }}>({count})</span>
              </>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {(wine.stock ?? 0) > 2 && (
              <span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 11.5, color: MUTED }}>
                <Package size={12} /> {wine.stock}
              </span>
            )}
            {wine.precio != null && wine.precio !== "" && (
              <span style={{ fontFamily: SERIF, fontSize: 14, color: GOLD, fontWeight: 700 }}>${Number(wine.precio).toLocaleString("es-AR")}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- UX-21: vistas de la biblioteca ----------
// Tres modos de visualización sobre la MISMA lista ya filtrada y ordenada
// (`sorted` en App): no hay lógica de búsqueda/filtros/orden por vista. Los
// tres abren la misma ficha (abrirVino en App). La preferencia vive solo en
// localStorage de este navegador; ante cualquier valor inválido o error de
// acceso se usa "tarjetas".
const VISTAS = [
  { id: "tarjetas", label: "Tarjetas", Icon: GalleryVertical },
  { id: "cuadricula", label: "Cuadrícula compacta", Icon: LayoutGrid },
  { id: "lista", label: "Lista compacta", Icon: List },
];
const VISTA_STORAGE_KEY = "micava.vista";
const VISTA_DEFAULT = "tarjetas";

function leerVistaGuardada() {
  try {
    const v = window.localStorage.getItem(VISTA_STORAGE_KEY);
    return VISTAS.some((x) => x.id === v) ? v : VISTA_DEFAULT;
  } catch {
    return VISTA_DEFAULT;
  }
}

function guardarVista(v) {
  try {
    window.localStorage.setItem(VISTA_STORAGE_KEY, v);
  } catch {
    // Sin almacenamiento disponible (p. ej. navegación privada estricta): la
    // vista elegida vale solo para esta sesión.
  }
}

function VistaSelector({ value, onChange }) {
  return (
    <div className="ux21-sel" role="group" aria-label="Vista de la biblioteca">
      {VISTAS.map(({ id, label, Icon }) => (
        <button key={id} type="button" aria-label={label} title={label} aria-pressed={value === id} onClick={() => onChange(id)}>
          <Icon size={17} />
        </button>
      ))}
    </div>
  );
}

// Bodega · añada en una línea: la bodega se recorta con "…", la añada nunca.
function BodegaAnada({ wine, className }) {
  if (!wine.bodega && !wine.anada) return <div className={className}>&nbsp;</div>;
  return (
    <div className={className}>
      {wine.bodega && <span className="ux21-sb">{wine.bodega}</span>}
      {wine.anada && <span className="ux21-sa">{wine.bodega ? " · " : ""}{wine.anada}</span>}
    </div>
  );
}

function FavoritoIcono({ size }) {
  return (
    <span role="img" aria-label="Favorito" style={{ lineHeight: 0, flexShrink: 0 }}>
      <Heart size={size} fill={DANGER} color={DANGER} aria-hidden="true" />
    </span>
  );
}

function WineTile({ wine, onClick }) {
  return (
    <button type="button" className="ux21-tile" onClick={onClick} title={wine.nombre}>
      <div className="ux21-tile-photo">
        {wine.foto ? <img src={wine.foto} alt="" loading="lazy" decoding="async" /> : <BottlePlaceholder size={30} />}
        <EstadoBadge wine={wine} style={{ position: "absolute", top: 6, right: 6, whiteSpace: "nowrap" }} />
      </div>
      <div className="ux21-tile-body">
        <div className="ux21-tile-name">{wine.nombre}</div>
        {wine.favorito && <span className="ux21-tile-fav"><FavoritoIcono size={12} /></span>}
        <BodegaAnada wine={wine} className="ux21-tile-sub" />
      </div>
    </button>
  );
}

function WineRow({ wine, onClick }) {
  return (
    <button type="button" className="ux21-row" onClick={onClick} title={wine.nombre}>
      <div className="ux21-row-thumb">
        {wine.foto ? <img src={wine.foto} alt="" loading="lazy" decoding="async" /> : <BottlePlaceholder size={18} />}
      </div>
      <div className="ux21-row-main">
        <div className="ux21-row-name">
          <span className="ux21-row-name-text">{wine.nombre}</span>
          {wine.favorito && <FavoritoIcono size={11} />}
        </div>
        {/* Móvil: bodega · añada y estado en la segunda línea, así el nombre
            usa todo el ancho de la fila (clave en pantallas de 320 px). */}
        <div className="ux21-row-line2">
          <BodegaAnada wine={wine} className="ux21-row-sub" />
          <EstadoBadge wine={wine} style={{ whiteSpace: "nowrap", flexShrink: 0 }} />
        </div>
      </div>
      {/* Escritorio: columnas alineadas (ver @media en UX21_CSS). */}
      <div className="ux21-row-col ux21-row-bodega">{wine.bodega || "—"}</div>
      <div className="ux21-row-col ux21-row-anada">{wine.anada || "—"}</div>
      <div className="ux21-row-col ux21-row-estado">
        <EstadoBadge wine={wine} style={{ whiteSpace: "nowrap" }} />
      </div>
    </button>
  );
}

const UX21_CSS = `
.ux21-card:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 2px; }
.ux21-sel { display: inline-flex; border: 1px solid ${BORDER}; border-radius: 8px; background: #FFFDFA; padding: 2px; gap: 2px; flex-shrink: 0; }
.ux21-sel button { width: 40px; height: 34px; display: flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 6px; background: transparent; color: ${MUTED}; cursor: pointer; padding: 0; }
.ux21-sel button[aria-pressed="true"] { background: ${CREAM}; border-color: ${GOLD}; color: ${BORDEAUX}; }
.ux21-sel button:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 1px; }
.ux21-tile, .ux21-row { appearance: none; -webkit-appearance: none; margin: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; box-sizing: border-box; min-width: 0; -webkit-tap-highlight-color: transparent; }
.ux21-tile img, .ux21-row img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ux21-sb { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.ux21-sa { flex-shrink: 0; white-space: pre; font-variant-numeric: tabular-nums; }

.ux21-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ux21-tile { display: flex; flex-direction: column; padding: 0; background: ${CARD_BG}; border: 1px solid ${BORDER}; border-radius: 10px; overflow: hidden; transition: box-shadow 0.15s ease, border-color 0.15s ease; }
.ux21-tile:hover { border-color: ${GOLD}; box-shadow: 0 6px 16px rgba(74,20,32,0.10); }
.ux21-tile:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 2px; }
.ux21-tile-photo { position: relative; width: 100%; aspect-ratio: 4 / 5; border-bottom: 1px solid ${BORDER}; overflow: hidden; }
.ux21-tile-body { position: relative; padding: 8px 10px 10px; }
.ux21-tile-name { font-family: ${SERIF}; font-size: 14.5px; line-height: 1.25; color: ${INK}; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.5em; padding-right: 14px; overflow-wrap: anywhere; }
.ux21-tile-fav { position: absolute; top: 10px; right: 8px; line-height: 0; }
.ux21-tile-sub { display: flex; margin-top: 3px; font-size: 12px; color: ${MUTED}; min-width: 0; }

.ux21-list { background: ${CARD_BG}; border: 1px solid ${BORDER}; border-radius: 12px; overflow: hidden; }
.ux21-row { width: 100%; display: grid; grid-template-columns: 44px minmax(0, 1fr); column-gap: 12px; align-items: center; padding: 8px 12px; min-height: 72px; background: transparent; border: 0; border-top: 1px solid ${BORDER}; }
.ux21-row:first-child { border-top: 0; }
.ux21-row:hover { background: ${CREAM}; }
.ux21-row:focus-visible { outline: 2px solid ${GOLD}; outline-offset: -2px; }
.ux21-row-thumb { width: 44px; aspect-ratio: 4 / 5; border-radius: 5px; overflow: hidden; border: 1px solid ${BORDER}; }
.ux21-row-main { min-width: 0; }
.ux21-row-name { display: flex; align-items: center; gap: 5px; min-width: 0; font-family: ${SERIF}; font-size: 15px; line-height: 1.3; color: ${INK}; }
.ux21-row-name-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.ux21-row-line2 { display: flex; align-items: center; gap: 8px; margin-top: 4px; min-width: 0; }
.ux21-row-sub { display: flex; flex: 1; min-width: 0; font-size: 12.5px; color: ${MUTED}; }
.ux21-row-col { display: none; }

@media (min-width: 600px) {
  .ux21-grid { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
}
@media (min-width: 680px) {
  .ux21-row { grid-template-columns: 44px minmax(0, 2fr) minmax(0, 1.3fr) 56px 118px; column-gap: 16px; padding: 8px 16px; min-height: 68px; }
  .ux21-row-line2 { display: none; }
  .ux21-row-col { display: block; font-size: 13px; color: ${MUTED}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ux21-row-anada { font-variant-numeric: tabular-nums; }
  .ux21-row-estado { justify-self: end; overflow: visible; }
}
`;

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = todavía no sabemos
  const [authResolved, setAuthResolved] = useState(false); // true solo cuando getSession() terminó
  const [profile, setProfile] = useState(undefined);
  const [wines, setWines] = useState([]);
  const [loading, setLoading] = useState(true);
  // UX-11/12/13 (P1): distingue la primera carga real (donde sí tiene
  // sentido tapar toda la pantalla con el spinner, porque todavía no hay
  // nada que mostrar) de cualquier recarga posterior — ya sea explícita
  // (guardar, favorito, stock, abrir, eliminar) o disparada por realtime.
  // Estas últimas ya NO deben esconder la grilla entera: se mantiene lo que
  // ya está en pantalla mientras `loadWines()` trae datos frescos por
  // detrás. No es estado (no necesita re-render propio), por eso es un ref.
  const hasLoadedOnceRef = useRef(false);
  // UX-08C.1: protección contra llamadas a loadWines() solapadas (una
  // explícita + una o más disparadas por realtime, p. ej. al agregar botella
  // o abrir una). Cada llamada reserva un número de secuencia al empezar;
  // si al terminar ya no es la más reciente, se descarta su resultado para
  // que una respuesta vieja nunca pueda pisar a una más nueva.
  const loadSeqRef = useRef(0);
  const [saveError, setSaveError] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("reciente");
  const [showFilters, setShowFilters] = useState(false);
  const [filterRegion, setFilterRegion] = useState("");
  const [filterLugar, setFilterLugar] = useState("");
  const [filterBodega, setFilterBodega] = useState("");
  const [filterVarietal, setFilterVarietal] = useState("");
  const [filterAnada, setFilterAnada] = useState("");
  const [filterEstado, setFilterEstado] = useState("todos");
  const [filterFavorito, setFilterFavorito] = useState(false);
  // UX-21: vista de la biblioteca. Solo presentación: no toca búsqueda,
  // filtros, orden ni el vino abierto.
  const [vista, setVista] = useState(leerVistaGuardada);
  const cambiarVista = (v) => {
    setVista(v);
    guardarVista(v);
  };
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  // ---- Etapa 7.2-B: onboarding de preferencias ----
  // lecturaPrefs: { carga: pendiente | sin_registro | con_registro | error, preferencias }
  const [lecturaPrefs, setLecturaPrefs] = useState({ carga: CARGA.PENDIENTE });
  // true solo si el perfil se creó en esta sesión (ProfileSetup): usuario nuevo.
  const [perfilRecienCreado, setPerfilRecienCreado] = useState(false);
  // Onboarding abierto desde la invitación: { pasoInicial, iniciarAlAbrir }.
  const [onboardingAbierto, setOnboardingAbierto] = useState(null);
  // La invitación no vuelve a mostrarse en la sesión si «Ahora no» no pudo guardarse.
  const [invitacionOculta, setInvitacionOculta] = useState(false);
  const [invitacionOcupada, setInvitacionOcupada] = useState(false);
  const [showPreferencias, setShowPreferencias] = useState(false);
  // 7.4-B4: «Elegir de mi cava» y la apertura pedida desde una recomendación.
  const [showQueTomo, setShowQueTomo] = useState(false);
  // 7.4-B2.2: en el celular «¿Qué tomo?» es una vista de pantalla completa,
  // no una ventana sobre la cava: mientras está abierto, la cava se OCULTA
  // (display: none; sigue montada, con su búsqueda y filtros) y al cerrar
  // vuelve a la posición en la que estaba. En escritorio no cambia nada.
  const [vistaMovil, setVistaMovil] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.(CONSULTA_VISTA_MOVIL).matches));
  useEffect(() => {
    const mq = window.matchMedia?.(CONSULTA_VISTA_MOVIL);
    if (!mq) return undefined;
    const cambio = () => setVistaMovil(mq.matches);
    mq.addEventListener?.("change", cambio);
    return () => mq.removeEventListener?.("change", cambio);
  }, []);
  const cavaOculta = showQueTomo && vistaMovil;
  const posicionCava = useRef(null);
  const abrirQueTomo = () => { posicionCava.current = window.scrollY; setShowQueTomo(true); };
  useLayoutEffect(() => {
    if (cavaOculta) { window.scrollTo(0, 0); return; }
    if (posicionCava.current !== null) { window.scrollTo(0, posicionCava.current); if (!showQueTomo) posicionCava.current = null; }
  }, [cavaOculta, showQueTomo]);
  const [aperturaPendiente, setAperturaPendiente] = useState(null); // { wineId, alConfirmar }
  const prefsSeqRef = useRef(0);
  const prefsUserId = session?.user?.id ?? null;
  const prefsRol = profile ? profile.role : null;

  useEffect(() => {
    setPerfilRecienCreado(false);
    setOnboardingAbierto(null);
    setInvitacionOculta(false);
    setShowPreferencias(false);
  }, [prefsUserId]);

  // Solo roles con cava propia leen preferencias. La lectura nunca bloquea la
  // biblioteca (salvo el instante posterior a crear el perfil) y tiene un
  // tiempo límite: si falla, no se muestra el onboarding.
  useEffect(() => {
    const seq = ++prefsSeqRef.current;
    setLecturaPrefs({ carga: CARGA.PENDIENTE });
    if (!prefsUserId || !rolConCava(prefsRol)) return;
    lecturaConTiempoLimite(leerPreferencias(supabase, prefsUserId)).then((l) => {
      if (seq === prefsSeqRef.current) setLecturaPrefs(l);
    });
  }, [prefsUserId, prefsRol]);

  // ---- INSTRUMENTACIÓN TEMPORAL UX-10 (diagnóstico, no toca lógica) ----
  useEffect(() => {
    dbg("APP_MOUNT");
  }, []);

  useEffect(() => {
    dbg("SESSION_CHANGED", {
      isUndefined: session === undefined,
      isNull: session === null,
      userId: session?.user?.id ?? null,
    });
  }, [session]);

  useEffect(() => {
    dbg("AUTHRESOLVED_CHANGED", { authResolved });
  }, [authResolved]);

  useEffect(() => {
    dbg("PROFILE_CHANGED", {
      isUndefined: profile === undefined,
      isNull: profile === null,
      role: profile?.role ?? null,
    });
  }, [profile]);
  // ---- FIN bloque de logging de cambios de estado ----

  useEffect(() => {
    // getSession() es la única fuente que determina si ya terminamos de
    // resolver el estado inicial (authResolved). onAuthStateChange puede
    // disparar antes, con un valor todavía no confiable — sigue
    // actualizando `session` con normalidad, pero nunca decide por sí solo
    // que ya terminamos de resolver.
    dbg("GETSESSION_START");
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        dbg("GETSESSION_RESULT", {
          hasSession: !!data?.session,
          userId: data?.session?.user?.id ?? null,
          error: error?.message ?? null,
        });
        setSession(data.session);
      })
      .catch((err) => {
        dbg("GETSESSION_CATCH_ERROR", { message: err?.message ?? String(err) });
        setSession(null);
      })
      .finally(() => {
        dbg("AUTHRESOLVED_SET_TRUE_CALLED");
        setAuthResolved(true);
      });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      dbg("ONAUTHSTATECHANGE", {
        event: _event,
        sessionIsNull: s === null,
        userId: s?.user?.id ?? null,
      });
      setSession(s);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (!session) {
      setProfile(null);
      loadWines();
      return;
    }
    (async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
      setProfile(data || null);
      loadWines();
    })();
    // Dependemos del id de usuario, no de la referencia de `session`: un
    // SIGNED_IN/TOKEN_REFRESHED redundante del mismo usuario (p. ej. al
    // recuperar foco de la pestaña) entrega un objeto `session` nuevo sin
    // que el usuario lógico cambie, y no necesitamos recargar perfil/vinos
    // en ese caso. `session` sigue actualizándose igual vía setSession en
    // onAuthStateChange (sin cambios ahí), así que el access_token que usan
    // handleSave/runIdentify/etc. sigue estando al día.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  useEffect(() => {
    const channel = supabase
      .channel("cava-cambios")
      .on("postgres_changes", { event: "*", schema: "public", table: "wines" }, loadWines)
      // UX-08: la fuente visible de puntuación pasa a ser consumos, no
      // ratings — se escucha la tabla que ahora importa para refrescar la
      // grilla (ratings sigue existiendo, pero ya no se lee desde la UI).
      .on("postgres_changes", { event: "*", schema: "public", table: "consumos" }, loadWines)
      // UX-08C: "+ Agregar botella" y el favorito directo desde la ficha
      // escriben en wine_privado por fuera del submit completo de edición —
      // se agrega esta tabla para que la grilla (y otras sesiones/pestañas)
      // se mantengan al día sin depender de que loadWines se dispare desde
      // el propio llamador local.
      .on("postgres_changes", { event: "*", schema: "public", table: "wine_privado" }, loadWines)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, []);

  async function loadWines() {
    if (!session) return;
    const seq = ++loadSeqRef.current;
    // UX-11/12/13 (P1): solo la primera carga real tapa la pantalla con el
    // spinner de pantalla completa. Cualquier recarga posterior — guardar,
    // favorito, stock, abrir una botella, eliminar, o disparada por
    // realtime — mantiene la grilla actual visible mientras trae datos
    // frescos por detrás, en vez de hacer desaparecer toda Mi Cava por un
    // cambio chico.
    const isFirstLoad = !hasLoadedOnceRef.current;
    if (isFirstLoad) setLoading(true);
    const { data, error } = await supabase
      .from("wines")
      .select("*, profiles(nombre), ratings(user_id, valor, profiles(nombre))")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      // UX-08C.1: una llamada vieja no debe pisar el estado de error de una
      // más nueva que ya esté en curso o haya terminado.
      if (seq === loadSeqRef.current) {
        setSaveError(true);
        setLoading(false);
        hasLoadedOnceRef.current = true;
      }
      return;
    }

    const { data: privados, error: privError } = await supabase
      .from("wine_privado")
      .select("wine_id, precio, stock, favorito")
      .eq("user_id", session.user.id);

    if (privError) {
      console.error(privError);
      if (seq === loadSeqRef.current) {
        setSaveError(true);
        setLoading(false);
        hasLoadedOnceRef.current = true;
      }
      return;
    }

    const privadoPorVino = Object.fromEntries((privados || []).map((p) => [p.wine_id, p]));

    // UX-08: se trae también `puntuacion` (antes solo `wine_id`, para contar
    // consumos) para poder calcular, sin ninguna consulta adicional ni
    // cambio de schema/RLS, el promedio derivado de experiencias puntuadas
    // que ahora reemplaza a `ratings` como fuente visible de puntuación.
    const { data: consumosData, error: consError } = await supabase.from("consumos").select("wine_id, puntuacion").eq("user_id", session.user.id);
    let statsConsumos = {};
    if (consError) {
      console.error(consError);
      // UX-11/12/13 (P1): antes esto quedaba completamente silencioso y
      // `statsConsumos` se calculaba igual como `{}` — mostrando "0
      // consumos"/sin promedio para todos los vinos como si fuera un dato
      // real, en vez de un fallo de carga. Ahora se avisa (reutilizando el
      // banner global existente — no se crea un mecanismo nuevo) y se
      // conservan las últimas estadísticas de consumo ya conocidas por vino,
      // en vez de resetearlas a cero.
      setSaveError(true);
      statsConsumos = Object.fromEntries(
        wines.map((w) => [
          w.id,
          {
            total: w.vecesConsumido || 0,
            suma: (w.experienciaPromedio || 0) * (w.experienciasPuntuadas || 0),
            puntuados: w.experienciasPuntuadas || 0,
          },
        ])
      );
    } else {
      (consumosData || []).forEach((c) => {
        if (!statsConsumos[c.wine_id]) statsConsumos[c.wine_id] = { total: 0, suma: 0, puntuados: 0 };
        statsConsumos[c.wine_id].total += 1;
        if (c.puntuacion != null) {
          statsConsumos[c.wine_id].suma += Number(c.puntuacion);
          statsConsumos[c.wine_id].puntuados += 1;
        }
      });
    }

    // UX-08C.1: si mientras se resolvían las consultas de arriba ya empezó
    // una llamada más nueva a loadWines() (p. ej. disparada por realtime),
    // esta respuesta quedó obsoleta — se descarta sin tocar wines/loading,
    // para que nunca pueda pisar un resultado más reciente.
    if (seq !== loadSeqRef.current) return;

    setWines(
      (data || []).map((w) => {
        const priv = privadoPorVino[w.id] || {};
        return {
          id: w.id,
          nombre: w.nombre,
          bodega: w.bodega,
          varietal: w.varietal,
          anada: w.anada,
          precio: priv.precio ?? null,
          maridaje: w.maridaje,
          region: w.region,
          lugar: w.lugar,
          stock: priv.stock ?? 0,
          favorito: priv.favorito ?? false,
          vecesConsumido: statsConsumos[w.id]?.total || 0,
          // UX-08: promedio derivado exclusivamente de consumos.puntuacion
          // != null — reemplaza a avgOf(ratings) como fuente visible en
          // WineCard, en el sort "rating-desc" y en la ficha de WineModal.
          experienciaPromedio: statsConsumos[w.id]?.puntuados ? statsConsumos[w.id].suma / statsConsumos[w.id].puntuados : null,
          experienciasPuntuadas: statsConsumos[w.id]?.puntuados || 0,
          foto: w.foto_url,
          userId: w.user_id,
          fechaAgregado: w.created_at,
          // ratings se preserva por reversibilidad (no se borra tabla, dato
          // ni código histórico) aunque ya no se lea desde la UX.
          ratings: Object.fromEntries(
            (w.ratings || []).map((r) => [r.user_id, { valor: Number(r.valor), nombre: r.profiles?.nombre || "—" }])
          ),
        };
      })
    );
    // Una carga que llegó completa hasta acá (wines + wine_privado +
    // consumos, los tres sin error) es la señal de que todo está al día de
    // nuevo — limpia cualquier banner de error que hubiera quedado de un
    // fallo anterior (de carga o de guardado).
    if (!consError) setSaveError(false);
    setLoading(false);
    hasLoadedOnceRef.current = true;
  }

  const handleCreateProfile = async (nombre) => {
    const { data, error } = await supabase.from("profiles").insert({ id: session.user.id, nombre }).select().single();
    if (!error) {
      setPerfilRecienCreado(true); // 7.2-B: usuario nuevo
      setProfile(data);
    }
  };

  // UX-11/12/13 (P0): un error acá YA NO cierra el modal, ni para alta
  // nueva ni para edición — ese era el riesgo confirmado por auditoría (un
  // guardado fallido podía descartar foto+IA+datos igual que si hubiera
  // tenido éxito). Devuelve { ok, error } en vez de un booleano: WineModal
  // (handleSubmit) decide qué hacer con cada caso, y el cierre del modal acá
  // solo ocurre cuando `ok === true` — el caso de alta nueva con éxito sigue
  // siendo el único lugar donde este archivo cierra el modal por sí mismo.
  // Nota de alcance: el `wines.upsert` y el `wine_privado.upsert` no son una
  // única operación atómica — si el primero tiene éxito y el segundo falla,
  // queda un registro en `wines` sin su `wine_privado` (visible igual vía
  // realtime aunque esta función reporte error). Documentado, no resuelto
  // acá: requeriría una función RPC transaccional, fuera de este bloque.
  // UX-20: `opciones.mantenerAbierto` (solo lo usa el alta "Lo estoy
  // probando") evita cerrar el modal tras guardar el vino, porque todavía
  // falta crear el consumo. Sin ese flag, el comportamiento es el de siempre.
  const handleSave = async (draft, photoBlob, isNewWine, opciones = {}) => {
    try {
      let foto_url = draft.foto && draft.foto.startsWith("http") ? draft.foto : null;
      if (photoBlob) {
        const base64 = await blobToBase64(photoBlob);
        const resp = await fetch("/api/upload-photo", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ wineId: draft.id, imageBase64: base64 }),
        });
        const result = await resp.json();
        if (!resp.ok) throw new Error(result.error || "No se pudo subir la foto");
        foto_url = result.url;
      }

      const winePayload = {
        id: draft.id,
        nombre: draft.nombre,
        bodega: draft.bodega || null,
        varietal: draft.varietal || null,
        anada: draft.anada ? Number(draft.anada) : null,
        maridaje: draft.maridaje || null,
        region: draft.region || null,
        lugar: draft.lugar || null,
        foto_url,
        user_id: draft.userId,
      };
      const { error: wineError } = await supabase.from("wines").upsert(winePayload);
      if (wineError) throw wineError;

      const privadoPayload = {
        wine_id: draft.id,
        user_id: draft.userId,
        precio: draft.precio ? Number(draft.precio) : null,
        stock: Math.max(0, Math.round(Number(draft.stock) || 0)),
        favorito: Boolean(draft.favorito),
      };
      const { error: privError } = await supabase.from("wine_privado").upsert(privadoPayload);
      if (privError) throw privError;

      setSaveError(false);
      await loadWines();
      if (isNewWine && !opciones.mantenerAbierto) {
        setShowForm(false);
        setEditing(null);
      }
      return { ok: true };
    } catch (err) {
      console.error(err);
      return { ok: false, error: err.message || "No se pudo guardar el vino. Revisá tu conexión y probá de nuevo." };
    }
  };

  // ---- Etapa 5: Abrir una botella + experiencias ----
  const handleAbrir = async (wineId) => {
    const { data, error } = await supabase.rpc("registrar_consumo", { p_wine_id: wineId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    await loadWines();
    return { stock: row.stock, consumoId: row.consumo_id };
  };

  // UX-11/12/13 (P0): antes esta función no comunicaba éxito/fracaso de
  // ninguna forma — ExperienceRow salía de edición como si siempre hubiera
  // funcionado, descartando en silencio lo escrito si `update` fallaba.
  // Ahora devuelve { ok, error } para que ExperienceRow decida si cerrar la
  // edición o quedarse con los datos ingresados y mostrar el motivo.
  const handleSaveExperiencia = async (consumoId, cambios) => {
    const { error } = await supabase.from("consumos").update(cambios).eq("id", consumoId);
    if (error) {
      console.error(error);
      return { ok: false, error: error.message || "No se pudo guardar la experiencia. Probá de nuevo." };
    }
    return { ok: true };
  };

  // UX-20: experiencia SIN stock ("Lo estoy probando" en el alta, el mismo
  // caso sobre un duplicado detectado, y "Probé este vino" en la ficha).
  // INSERT directo en `consumos`, permitido por la policy existente
  // "consumos: registrar en propio vino" (user_id propio + can_edit + vino
  // propio). No toca wine_privado: el stock nunca cambia por esta vía.
  // `registrar_consumo` (Abrir una botella) no se usa ni se modifica.
  // Devuelve { ok, error } — el llamador solo avanza si ok === true.
  const handleRegistrarExperiencia = async (wineId, { puntuacion = null, comida = null, comentario = null } = {}) => {
    const { error } = await supabase
      .from("consumos")
      .insert({ wine_id: wineId, user_id: session.user.id, puntuacion, comida, comentario });
    if (error) {
      console.error(error);
      return { ok: false, error: error.message || "No se pudo registrar la experiencia. Probá de nuevo." };
    }
    await loadWines();
    return { ok: true };
  };

  // UX-20 (D5): abre la ficha de un vino existente desde el alta (duplicado
  // + "Solo quiero guardarlo"). El modal se remonta por `key` (ver render),
  // así entra en modo ficha con su propio estado limpio.
  const handleOpenWine = (wine) => {
    setEditing(wine);
    setShowForm(true);
  };
  // UX-21: las tres vistas de la biblioteca abren la ficha con esta misma
  // función (es exactamente lo que hacía el onClick inline de WineCard).
  const abrirVino = handleOpenWine;

  // UX-08C: favorito directo desde la ficha — update acotado a esa única
  // columna de wine_privado, sin pasar por el upsert completo de
  // handleSave (que reescribiría precio/stock con lo que haya en el draft
  // de ese momento). Devuelve true/false para que WineModal solo actualice
  // su estado local si la escritura fue realmente exitosa.
  const handleToggleFavorito = async (wineId, nuevoValor) => {
    const { error } = await supabase
      .from("wine_privado")
      .update({ favorito: nuevoValor })
      .eq("wine_id", wineId)
      .eq("user_id", session.user.id);
    if (error) {
      console.error(error);
      setSaveError(true);
      return false;
    }
    await loadWines();
    return true;
  };

  // UX-08C.1: "+ Agregar botella" (reposición) — suma `cantidad` (>= 1) al
  // stock existente sin crear un consumo ni un vino nuevo. Siempre
  // disponible sin importar el stock actual: AGREGAR (adquirir/incorporar)
  // es una acción separada de ABRIR (consumir). Sin RPC/migración: se lee
  // el stock fresco de wine_privado (no el que tenga en memoria el
  // WineModal, que puede estar desactualizado) y se escribe stock+cantidad
  // en un UPDATE que toca únicamente esa columna — precio y favorito quedan
  // intactos. Esto no es perfectamente atómico (dos escrituras casi
  // simultáneas podrían pisarse), riesgo aceptado conscientemente para esta
  // beta; la única forma de garantizarlo del todo sería una función de
  // Postgres dedicada, que no se crea en esta tarea. Devuelve el stock
  // nuevo, o null si falló (para que WineModal nunca muestre un incremento
  // ficticio).
  // UX-19: `nuevoPrecio` es un parámetro opcional, usado solo por el flujo
  // de "Agregar a este vino" (duplicado detectado en un alta nueva) para
  // actualizar también el precio del vino existente. Se incluye en el MISMO
  // `.update()` que el stock —un único UPDATE de Postgres sobre una sola
  // fila no puede aplicarse parcialmente entre sus propias columnas— así
  // que esto no compromete la atomicidad del stock ni requiere una RPC
  // nueva. Todos los demás llamados existentes (que solo pasan wineId y
  // cantidad) siguen funcionando igual que antes.
  const handleAgregarBotella = async (wineId, cantidad = 1, nuevoPrecio = null) => {
    const cantidadSegura = Math.max(1, Math.trunc(cantidad) || 1);
    const { data: actual, error: readError } = await supabase
      .from("wine_privado")
      .select("stock")
      .eq("wine_id", wineId)
      .eq("user_id", session.user.id)
      .single();
    if (readError) {
      console.error(readError);
      setSaveError(true);
      return null;
    }

    const updatePayload = { stock: (actual.stock ?? 0) + cantidadSegura };
    if (nuevoPrecio != null && !Number.isNaN(nuevoPrecio)) {
      updatePayload.precio = nuevoPrecio;
    }

    const { data: actualizado, error: writeError } = await supabase
      .from("wine_privado")
      .update(updatePayload)
      .eq("wine_id", wineId)
      .eq("user_id", session.user.id)
      .select("stock")
      .single();
    if (writeError) {
      console.error(writeError);
      setSaveError(true);
      return null;
    }

    await loadWines();
    return actualizado.stock;
  };

  const handleRate = async (wineId, valor) => {
    try {
      if (valor > 0) {
        const { error } = await supabase.from("ratings").upsert({ wine_id: wineId, user_id: session.user.id, valor }, { onConflict: "wine_id,user_id" });
        if (error) throw error;
      } else {
        await supabase.from("ratings").delete().eq("wine_id", wineId).eq("user_id", session.user.id);
      }
      await loadWines();
    } catch (err) {
      console.error(err);
      setSaveError(true);
    }
  };

  // UX-11/12/13 (P0/P1): antes esto cerraba el modal (`setShowForm(false)`)
  // y borraba la foto del bucket incondicionalmente, incluso si el DELETE
  // fallaba — dando la falsa impresión de que el vino se había eliminado.
  // Ahora devuelve { ok, error }: el cierre del modal lo decide WineModal
  // (handleDeleteConfirm) solo cuando ok === true, y la foto del bucket
  // únicamente se borra si el vino realmente se eliminó (si no, borrar la
  // foto dejaría al vino existente sin su imagen).
  const handleDelete = async (id) => {
    try {
      const { error } = await supabase.from("wines").delete().eq("id", id);
      if (error) throw error;
      await loadWines();
      // Borrar la foto del bucket es solo prolijidad — si falla, no importa,
      // el vino ya se borró igual.
      supabase.storage.from(PHOTOS_BUCKET).remove([`${id}.jpg`]).catch(() => {});
      return { ok: true };
    } catch (err) {
      console.error(err);
      return { ok: false, error: err.message || "No se pudo eliminar el vino. Probá de nuevo." };
    }
  };

  const uniqueValues = (key) =>
    Array.from(new Set(wines.map((w) => w[key]).filter((v) => v != null && String(v).trim() !== ""))).sort((a, b) =>
      String(a).localeCompare(String(b))
    );

  const regionOptions = uniqueValues("region");
  const lugarOptions = uniqueValues("lugar");
  const bodegaOptions = uniqueValues("bodega");
  const varietalOptions = uniqueValues("varietal");
  const anadaOptions = Array.from(new Set(wines.map((w) => w.anada).filter((v) => v != null && String(v).trim() !== "")))
    .sort((a, b) => Number(b) - Number(a));

  const hasActiveFilters =
    search.trim() !== "" ||
    filterRegion !== "" ||
    filterLugar !== "" ||
    filterBodega !== "" ||
    filterVarietal !== "" ||
    filterAnada !== "" ||
    filterEstado !== "todos" ||
    filterFavorito;

  const clearFilters = () => {
    setSearch("");
    setFilterRegion("");
    setFilterLugar("");
    setFilterBodega("");
    setFilterVarietal("");
    setFilterAnada("");
    setFilterEstado("todos");
    setFilterFavorito(false);
  };

  const filtered = wines.filter((w) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      q === "" ||
      w.nombre.toLowerCase().includes(q) ||
      (w.bodega || "").toLowerCase().includes(q) ||
      (w.varietal || "").toLowerCase().includes(q) ||
      (w.region || "").toLowerCase().includes(q) ||
      (w.lugar || "").toLowerCase().includes(q) ||
      String(w.anada || "").toLowerCase().includes(q);

    const matchesRegion = !filterRegion || w.region === filterRegion;
    const matchesLugar = !filterLugar || w.lugar === filterLugar;
    const matchesBodega = !filterBodega || w.bodega === filterBodega;
    const matchesVarietal = !filterVarietal || w.varietal === filterVarietal;
    const matchesAnada = !filterAnada || String(w.anada) === String(filterAnada);
    const stock = w.stock ?? 0;
    // UX-20: "guardados" = stock 0 y 0 consumos (ver esGuardado). Las otras
    // tres opciones conservan exactamente su lógica anterior.
    const matchesEstado =
      filterEstado === "todos" ||
      (filterEstado === "con" && stock > 0) ||
      (filterEstado === "sin" && (w.vecesConsumido ?? 0) > 0) ||
      (filterEstado === "guardados" && esGuardado(w));
    const matchesFavorito = !filterFavorito || w.favorito;

    return matchesSearch && matchesRegion && matchesLugar && matchesBodega && matchesVarietal && matchesAnada && matchesEstado && matchesFavorito;
  });

  const sorted = [...filtered].sort((a, b) => {
    switch (sortBy) {
      case "nombre": return a.nombre.localeCompare(b.nombre);
      case "nombre-desc": return b.nombre.localeCompare(a.nombre);
      case "precio-desc": return (Number(b.precio) || 0) - (Number(a.precio) || 0);
      case "precio-asc": return (Number(a.precio) || 0) - (Number(b.precio) || 0);
      case "stock-desc": return (Number(b.stock) || 0) - (Number(a.stock) || 0);
      case "rating-desc": return (b.experienciaPromedio || 0) - (a.experienciaPromedio || 0);
      case "anada-desc": return (Number(b.anada) || 0) - (Number(a.anada) || 0);
      // UX-07: orden por defecto ("reciente" / "Más recientes"). Primero el
      // grupo con stock > 0, después el grupo con stock === 0 — sin importar
      // cuántas botellas tenga cada uno dentro de su grupo (stock 1 y stock
      // 10 son el mismo grupo). Dentro de cada grupo, más recientemente
      // agregado primero. `fechaTime` cae a 0 ante una fecha nula/inválida,
      // para que ese caso quede al final de su grupo en vez de romper el
      // orden del sort.
      default: {
        const tieneStockA = (a.stock ?? 0) > 0 ? 1 : 0;
        const tieneStockB = (b.stock ?? 0) > 0 ? 1 : 0;
        if (tieneStockA !== tieneStockB) return tieneStockB - tieneStockA;
        return fechaTime(b.fechaAgregado) - fechaTime(a.fechaAgregado);
      }
    }
  });

  const role = profile?.role || "editor";
  const hasProfile = Boolean(session && profile);
  const canEdit = hasProfile && (role === "admin" || role === "editor");
  const isAdmin = hasProfile && role === "admin";
  const hasCava = hasProfile && role !== "viewer";
  const totalVinos = wines.length;
  const disponibles = wines.filter((w) => (w.stock ?? 0) > 0).length;
  const tomados = wines.filter((w) => (w.vecesConsumido ?? 0) > 0).length;

  // ---- INSTRUMENTACIÓN TEMPORAL UX-10: qué rama de render se eligió ----
  // Puramente diagnóstico — no reemplaza ni modifica las condiciones reales
  // de abajo, solo las reproduce en una variable para loguearlas. Se loguea
  // en cada pasada de render (no en un efecto) para no perderse frames que
  // no lleguen a confirmarse visualmente.
  const __ux10Branch = !authResolved
    ? "AUTH_LOADING"
    : session && profile === undefined
    ? "PROFILE_LOADING"
    : session && profile === null
    ? "PROFILE_SETUP"
    : !session
    ? "PUBLIC_NO_SESSION"
    : "AUTHENTICATED";
  dbg("RENDER_BRANCH", {
    branch: __ux10Branch,
    authResolved,
    sessionIsUndefined: session === undefined,
    sessionIsNull: session === null,
    userId: session?.user?.id ?? null,
    profileIsUndefined: profile === undefined,
    profileIsNull: profile === null,
  });
  // ---- FIN instrumentación de rama de render ----

  // Mientras authResolved sea false (getSession() todavía no terminó, con
  // éxito o con error), no renderizamos ningún estado de usuario (ni
  // logueado ni deslogueado) — solo una pantalla neutra. No usamos
  // `session` para esta decisión porque onAuthStateChange puede escribirle
  // un valor transitorio antes de que getSession() resuelva de verdad.
  // Además, si hay sesión válida pero el perfil todavía no llegó
  // (profile === undefined), tampoco renderizamos: evita el flash de
  // "Mi Cava es personal / Iniciar sesión" en el frame en que ya sabemos
  // que el usuario está autenticado pero aún no sabemos su perfil/rol.
  if (!authResolved || (session && profile === undefined)) {
    return (
      <div style={{ minHeight: "100vh", background: CREAM, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Loader2 size={28} color={MUTED} style={{ animation: "spin 0.8s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    );
  }

  if (session && profile === null) {
    return <ProfileSetup onSubmit={handleCreateProfile} />;
  }

  // ---- Etapa 7.2-B: onboarding ----
  const decisionOnboarding = session && profile ? decidirOnboarding({ rol: profile.role, lectura: lecturaPrefs, perfilRecienCreado }) : "nada";
  const cerrarOnboarding = ({ preferencias, confirmado }) => {
    setOnboardingAbierto(null);
    setPerfilRecienCreado(false);
    if (preferencias) setLecturaPrefs({ carga: CARGA.CON_REGISTRO, preferencias });
    if (!confirmado) setInvitacionOculta(true);
  };
  // Usuario nuevo: breve espera hasta saber si ya tiene preferencias (con tiempo límite).
  if (session && profile && perfilRecienCreado && decisionOnboarding === null && !onboardingAbierto) {
    return (
      <div style={{ minHeight: "100vh", background: CREAM, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Loader2 size={28} color={MUTED} style={{ animation: "spin 0.8s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      </div>
    );
  }
  if (session && profile && (onboardingAbierto || decisionOnboarding === "pantalla")) {
    const prefsActuales = lecturaPrefs.preferencias || null;
    return (
      <Onboarding
        client={supabase}
        userId={session.user.id}
        preferencias={prefsActuales}
        pasoInicial={onboardingAbierto ? onboardingAbierto.pasoInicial : pasoParaReanudar(prefsActuales)}
        iniciarAlAbrir={onboardingAbierto ? onboardingAbierto.iniciarAlAbrir : false}
        tema={TEMA}
        onSalir={cerrarOnboarding}
      />
    );
  }
  const mostrarInvitacion = decisionOnboarding === "invitacion" && !invitacionOculta;
  const abrirDesdeInvitacion = () => {
    const p = lecturaPrefs.preferencias || null;
    const enCurso = p?.estado === ESTADOS.STARTED;
    setOnboardingAbierto({ pasoInicial: Math.max(PASOS.TIPOS, pasoParaReanudar(p)), iniciarAlAbrir: !enCurso });
  };
  const omitirDesdeInvitacion = async () => {
    setInvitacionOcupada(true);
    const r = await escrituraConTiempoLimite(omitirOnboarding(supabase, session.user.id));
    setInvitacionOcupada(false);
    if (r.ok && r.preferencias) setLecturaPrefs({ carga: CARGA.CON_REGISTRO, preferencias: r.preferencias });
    else setInvitacionOculta(true);
  };

  return (
    <div style={{ minHeight: "100vh", background: CREAM, fontFamily: SANS, color: INK }}>
      <div data-cava="encabezado" style={{ background: `linear-gradient(135deg, ${BORDEAUX} 0%, ${BORDEAUX_DARK} 100%)`, padding: "24px 24px 20px", ...(cavaOculta ? { display: "none" } : {}) }}>
        <div style={{ maxWidth: 1000, margin: "0 auto", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 32, color: CREAM, fontWeight: 700, borderBottom: `2px solid ${GOLD}`, display: "inline-block", paddingBottom: 4 }}>Mi Cava</h1>
            {hasCava && (
              <p style={{ margin: "6px 0 0", color: GOLD_SOFT, fontSize: 13, opacity: 0.9 }}>
                {totalVinos} {totalVinos === 1 ? "vino registrado" : "vinos registrados"}
                {totalVinos > 0 && <> · {disponibles} disponible{disponibles === 1 ? "" : "s"} · {tomados} tomado{tomados === 1 ? "" : "s"}</>}
              </p>
            )}
            <p style={{ margin: "8px 0 0", color: GOLD_SOFT, fontSize: 13.5 }}>
              {hasProfile ? (
                <>
                  Entraste como <strong>{profile.nombre}</strong> ·{" "}
                  {hasCava && (
                    <>
                      <button onClick={() => setShowPreferencias(true)} style={{ background: "none", border: "none", color: GOLD_SOFT, textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 13.5 }}>
                        Mis preferencias
                      </button>{" "}
                      ·{" "}
                    </>
                  )}
                  <button onClick={() => supabase.auth.signOut()} style={{ background: "none", border: "none", color: GOLD_SOFT, textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 13.5 }}>
                    cerrar sesión
                  </button>
                </>
              ) : (
                "Viendo la cava"
              )}
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {hasCava && (
              <button
                onClick={abrirQueTomo}
                style={{ display: "flex", alignItems: "center", gap: 8, background: "transparent", color: CREAM, border: `1px solid ${GOLD}`, borderRadius: 8, padding: "12px 16px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
              >
                <Wine size={17} /> ¿Qué tomo?
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setShowAdmin(true)}
                style={{ display: "flex", alignItems: "center", gap: 8, background: "transparent", color: GOLD_SOFT, border: `1px solid ${GOLD_SOFT}`, borderRadius: 8, padding: "12px 16px", fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
              >
                <Shield size={15} /> Administración
              </button>
            )}
            {canEdit ? (
              <button
                onClick={() => { setEditing(null); setShowForm(true); }}
                style={{ display: "flex", alignItems: "center", gap: 8, background: GOLD, color: BORDEAUX_DARK, border: "none", borderRadius: 8, padding: "12px 18px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
              >
                <Plus size={17} /> Agregar vino
              </button>
            ) : !hasProfile ? (
              <button
                onClick={() => setShowLogin(true)}
                style={{ display: "flex", alignItems: "center", gap: 8, background: "transparent", color: GOLD_SOFT, border: `1px solid ${GOLD_SOFT}`, borderRadius: 8, padding: "10px 16px", fontSize: 13.5, fontWeight: 600, cursor: "pointer" }}
              >
                <LogIn size={15} /> Iniciar sesión
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div data-cava="contenido" style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 24px 60px", ...(cavaOculta ? { display: "none" } : {}) }}>
        {!hasCava && hasProfile ? (
          <div style={{ textAlign: "center", padding: "80px 20px", border: `1px dashed ${BORDER}`, borderRadius: 12, background: CARD_BG }}>
            <Wine size={38} color={GOLD} strokeWidth={1.2} style={{ marginBottom: 14 }} />
            <h3 style={{ fontFamily: SERIF, fontSize: 20, margin: "0 0 6px", color: BORDEAUX }}>Todavía no tenés tu propia Cava</h3>
            <p style={{ color: MUTED, fontSize: 14, maxWidth: 360, margin: "0 auto" }}>
              Por ahora podés ingresar a CavaVinos, pero cargar y armar tu propia biblioteca de vinos es para cuentas Editor. Descubrir (ver y seguir las cavas de otras personas) todavía no está disponible.
            </p>
          </div>
        ) : !hasProfile ? (
          <div style={{ textAlign: "center", padding: "80px 20px", border: `1px dashed ${BORDER}`, borderRadius: 12, background: CARD_BG }}>
            <Wine size={38} color={GOLD} strokeWidth={1.2} style={{ marginBottom: 14 }} />
            <h3 style={{ fontFamily: SERIF, fontSize: 20, margin: "0 0 6px", color: BORDEAUX }}>Mi Cava es personal</h3>
            <p style={{ color: MUTED, fontSize: 14, margin: "0 0 20px" }}>Iniciá sesión para ver y armar tu propia biblioteca de vinos.</p>
            <button
              onClick={() => setShowLogin(true)}
              style={{ display: "inline-flex", alignItems: "center", gap: 8, background: BORDEAUX, color: CREAM, border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              <LogIn size={16} /> Iniciar sesión
            </button>
          </div>
        ) : (
        <>
        {mostrarInvitacion && (
          <InvitacionOnboarding
            tema={TEMA}
            enCurso={lecturaPrefs.preferencias?.estado === ESTADOS.STARTED}
            ocupado={invitacionOcupada}
            onEmpezar={abrirDesdeInvitacion}
            onAhoraNo={omitirDesdeInvitacion}
          />
        )}
        {wines.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <div style={{ position: "relative", flex: "1 1 240px" }}>
                <Search size={16} color={MUTED} style={{ position: "absolute", left: 12, top: 12 }} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, bodega, varietal, región, lugar o añada..." style={{ ...inputStyle, paddingLeft: 36 }} />
              </div>
              <button
                onClick={() => setShowFilters((v) => !v)}
                style={{
                  display: "flex", alignItems: "center", gap: 7, padding: "10px 14px", borderRadius: 8,
                  border: `1px solid ${showFilters || hasActiveFilters ? GOLD : BORDER}`,
                  background: showFilters || hasActiveFilters ? CREAM : "#FFFDFA",
                  color: INK, fontSize: 14, cursor: "pointer", whiteSpace: "nowrap",
                }}
              >
                <SlidersHorizontal size={15} /> Filtros
                {hasActiveFilters && (
                  <span style={{ background: GOLD, color: BORDEAUX_DARK, borderRadius: 999, fontSize: 11, fontWeight: 700, padding: "1px 6px" }}>●</span>
                )}
              </button>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ ...inputStyle, width: "auto", cursor: "pointer" }}>
                <option value="reciente">Más recientes</option>
                <option value="nombre">Nombre (A-Z)</option>
                <option value="nombre-desc">Nombre (Z-A)</option>
                <option value="rating-desc">Mejor puntuados</option>
                <option value="precio-desc">Precio: mayor a menor</option>
                <option value="precio-asc">Precio: menor a mayor</option>
                <option value="stock-desc">Stock: mayor a menor</option>
                <option value="anada-desc">Añada más nueva</option>
              </select>
            </div>

            {showFilters && (
              <div style={{ marginTop: 12, padding: 14, border: `1px solid ${BORDER}`, borderRadius: 10, background: CARD_BG, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                <select value={filterRegion} onChange={(e) => setFilterRegion(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="">Región: todas</option>
                  {regionOptions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <select value={filterLugar} onChange={(e) => setFilterLugar(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="">Lugar: todos</option>
                  {lugarOptions.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <select value={filterBodega} onChange={(e) => setFilterBodega(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="">Bodega: todas</option>
                  {bodegaOptions.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <select value={filterVarietal} onChange={(e) => setFilterVarietal(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="">Varietal: todos</option>
                  {varietalOptions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <select value={filterAnada} onChange={(e) => setFilterAnada(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="">Añada: todas</option>
                  {anadaOptions.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
                <select value={filterEstado} onChange={(e) => setFilterEstado(e.target.value)} style={{ ...inputStyle, cursor: "pointer" }}>
                  <option value="todos">Estado: todos</option>
                  <option value="con">Tengo</option>
                  <option value="sin">Tomé</option>
                  <option value="guardados">Guardados</option>
                </select>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: INK, cursor: "pointer" }}>
                  <input type="checkbox" checked={filterFavorito} onChange={(e) => setFilterFavorito(e.target.checked)} />
                  Solo favoritos
                </label>
              </div>
            )}

            {/* UX-21: contador + "Limpiar filtros" a la izquierda, selector de
                vista a la derecha. */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", minWidth: 0 }}>
                <span style={{ fontSize: 12.5, color: MUTED }}>
                  {sorted.length} {sorted.length === 1 ? "vino" : "vinos"}
                </span>
                {hasActiveFilters && (
                  <button onClick={clearFilters} style={{ background: "none", border: "none", color: MUTED, textDecoration: "underline", cursor: "pointer", fontSize: 12.5, padding: 0 }}>
                    Limpiar filtros
                  </button>
                )}
              </div>
              <VistaSelector value={vista} onChange={cambiarVista} />
            </div>
          </div>
        )}

        {saveError && (
          <div style={{ background: "#F5E6E1", border: `1px solid ${DANGER}`, color: DANGER, padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 18 }}>
            Algo no se pudo guardar o cargar. Revisá tu conexión y probá de nuevo.
          </div>
        )}

        {loading ? (
          <div style={{ display: "flex", justifyContent: "center", padding: "80px 0", color: MUTED }}>
            <Loader2 size={26} style={{ animation: "spin 0.8s linear infinite" }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
          </div>
        ) : wines.length === 0 ? (
          <div style={{ textAlign: "center", padding: "70px 20px", border: `1px dashed ${BORDER}`, borderRadius: 12, background: CARD_BG }}>
            <Wine size={38} color={GOLD} strokeWidth={1.2} style={{ marginBottom: 14 }} />
            <h3 style={{ fontFamily: SERIF, fontSize: 20, margin: "0 0 6px", color: BORDEAUX }}>{canEdit ? "Empiecen la cava" : "Todavía no hay vinos cargados"}</h3>
            {canEdit ? (
              <>
                <p style={{ color: MUTED, fontSize: 14, margin: "0 0 20px" }}>Sé el primero en cargar un vino para que los demás lo puntúen.</p>
                <button
                  onClick={() => { setEditing(null); setShowForm(true); }}
                  style={{ display: "inline-flex", alignItems: "center", gap: 8, background: BORDEAUX, color: CREAM, border: "none", borderRadius: 8, padding: "10px 18px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
                >
                  <Plus size={16} /> Agregar vino
                </button>
              </>
            ) : (
              <p style={{ color: MUTED, fontSize: 14 }}>Volvé más adelante.</p>
            )}
          </div>
        ) : sorted.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 0" }}>
            <p style={{ color: MUTED, margin: "0 0 10px" }}>No encontramos vinos que coincidan con tu búsqueda.</p>
            <button onClick={clearFilters} style={{ background: "none", border: `1px solid ${BORDER}`, color: INK, borderRadius: 8, padding: "8px 16px", cursor: "pointer", fontSize: 13.5 }}>
              Limpiar filtros
            </button>
          </div>
        ) : vista === "cuadricula" ? (
          <div className="ux21-grid">
            {sorted.map((wine) => (
              <WineTile key={wine.id} wine={wine} onClick={() => abrirVino(wine)} />
            ))}
          </div>
        ) : vista === "lista" ? (
          <div className="ux21-list">
            {sorted.map((wine) => (
              <WineRow key={wine.id} wine={wine} onClick={() => abrirVino(wine)} />
            ))}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 16 }}>
            {sorted.map((wine) => (
              <WineCard
                key={wine.id}
                wine={wine}
                clickable={hasProfile}
                onClick={() => abrirVino(wine)}
              />
            ))}
          </div>
        )}
        <style>{UX21_CSS}</style>
        </>
        )}
      </div>

      {showForm && hasProfile && (
        <WineModal
          // UX-20: `key` hace que pasar del alta a la ficha de un vino
          // existente (handleOpenWine) remonte el modal con estado limpio,
          // en vez de reutilizar el estado interno del alta.
          key={editing ? editing.id : "nuevo"}
          wine={editing}
          myUserId={session.user.id}
          myName={profile.nombre}
          canEdit={canEdit}
          accessToken={session.access_token}
          existingWines={wines}
          onSave={handleSave}
          onDelete={handleDelete}
          onRate={handleRate}
          onAbrir={handleAbrir}
          onSaveExperiencia={handleSaveExperiencia}
          onRegistrarExperiencia={handleRegistrarExperiencia}
          onToggleFavorito={handleToggleFavorito}
          onAgregarBotella={handleAgregarBotella}
          onOpenWine={handleOpenWine}
          onCancel={() => { setShowForm(false); setEditing(null); setAperturaPendiente(null); }}
          abrirAlEntrar={Boolean(editing && aperturaPendiente?.wineId === editing.id)}
          onAperturaConfirmada={(consumoId, stock) => {
            if (editing && aperturaPendiente?.wineId === editing.id) aperturaPendiente.alConfirmar(consumoId, stock);
          }}
          onLeerReserva={(wineId) => leerReservaDeVino(supabase, { userId: session.user.id, wineId })}
          onQuitarReserva={async (wineId) => {
            const r = await quitarReserva(session.access_token, wineId);
            return { ok: r.status === 200 };
          }}
        />
      )}

      {showQueTomo && hasCava && (
        <QueTomo
          accessToken={session.access_token}
          client={supabase}
          userId={session.user.id}
          tema={TEMA}
          vinos={wines}
          Botella={BottlePlaceholder}
          onCerrar={() => setShowQueTomo(false)}
          // La ficha se abre POR ENCIMA (WineModal, zIndex 50): «¿Qué tomo?»
          // sigue montado y conserva la conversación al volver.
          onAbrirFicha={(wineId) => {
            const vino = wines.find((w) => w.id === wineId);
            if (vino) handleOpenWine(vino);
          }}
        />
      )}

      {showPreferencias && hasCava && (
        <MisPreferencias
          client={supabase}
          userId={session.user.id}
          lecturaInicial={lecturaPrefs}
          tema={TEMA}
          onCerrar={(preferencias) => {
            setShowPreferencias(false);
            if (preferencias) setLecturaPrefs({ carga: CARGA.CON_REGISTRO, preferencias });
          }}
        />
      )}

      {showAdmin && isAdmin && <AdminPanel myUserId={session.user.id} accessToken={session.access_token} onClose={() => setShowAdmin(false)} />}

      {showLogin && <LoginModal onClose={() => setShowLogin(false)} />}
    </div>
  );
}
