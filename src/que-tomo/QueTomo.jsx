// =============================================================================
// Etapa 7.4-B2.2: pantalla conversacional «¿Qué tomo?».
// =============================================================================
// Se abre directo en una conversación: recupera la última si sigue vigente
// (2 horas desde su último mensaje); si venció, abre una nueva y la anterior
// queda en el historial. Las vencidas se consultan pero no se continúan.
//
// Escribe solo por POST /api/que-tomo (acción «turno», confirmación atómica);
// lee sesiones, turnos e ítems con el cliente del usuario (RLS). Un envío a la
// vez. Si la respuesta se pierde, comprueba en la base antes de permitir el
// reenvío, para no duplicar mensajes.
//
// Las tarjetas abren la ficha habitual del vino POR ENCIMA de esta pantalla
// (WineModal, zIndex 50 > 40): al cerrarla, la conversación sigue intacta.
// Sin IA (B2.5) el texto libre recibe una respuesta informativa: la única
// sugerencia disponible es «Elegir de mi cava», solo hasta la primera
// recomendación de cada conversación.
//
// Celular: vista de pantalla completa; App.jsx oculta la cava mientras está
// abierta. Ver useVistaMovil.
// =============================================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Wine, Loader2, RotateCcw, Info, History, SquarePen, ArrowLeft, SendHorizontal, ChevronRight, Clock, PencilLine } from "lucide-react";
import { enviarTurno, registrarEvento } from "./api.js";
import { leerHistorial, leerConversacion } from "./conversacionDatos.js";
import {
  AVISO_VIGENCIA, SUGERENCIAS, MAX_TEXTO, RESULTADO_ENVIO, estaVigente, msHastaVencer, resumirConversaciones, fechaLegible,
  mensajesDesdeBase, mensajesDesdeSalida, clasificarRespuesta, mensajeDeFalla, envioGuardado, conversacionCreadaPorEnvio,
  estadoActualDeVino, sugerenciasDisponibles,
} from "./conversacion.js";

// Antes de comprobar un envío incierto se espera un momento: si el servidor
// todavía estaba confirmando, la comprobación lo encuentra guardado.
const ESPERA_COMPROBACION_MS = 2500;

const conversacionVacia = () => ({ sesionId: null, mensajes: [], ultimaActividad: null, forzarVencida: false });

// 7.4-B2.2: vista de celular cuando la pantalla es angosta O baja (celular
// acostado). App.jsx usa la misma consulta para ocultar la cava.
export const CONSULTA_VISTA_MOVIL = "(max-width: 759px), (max-height: 599px)";

// Vista de celular a pantalla completa (la cava está oculta por App.jsx, así
// que no hay nada debajo que se pueda exponer).
//  - Teclado: Safari no achica la página al mostrarlo, solo la zona visible
//    (visualViewport). La altura de la vista se ajusta ÚNICAMENTE cuando esa
//    zona cambia de tamaño (abrir/cerrar teclado, rotar) y la página vuelve a
//    su origen. No se reacciona a los desplazamientos del dedo.
//  - La página no debe desplazarse nunca mientras la vista está abierta: si
//    iOS la mueve (p. ej. al enfocar el campo), vuelve a 0.
//  - Gestos: Safari ignora overscroll-behavior fuera de un contenedor con
//    desplazamiento y touch-action no permite excluir al campo de texto
//    dentro de una zona bloqueada. Por eso, SOLO dentro de esta vista y solo
//    para arrastres de un dedo, se cancela el movimiento que no empieza en la
//    lista de mensajes (encabezado, sugerencias, márgenes, campo de texto que
//    no tiene nada que desplazar). Si el texto del campo es más largo que lo
//    visible, el campo se desplaza normalmente. Toques, botones y escritura no
//    se afectan.
//  - La altura va en --qt-alto del CONTENEDOR (.qt-fondo): las variables CSS
//    se heredan hacia adentro, no hacia afuera.
// En escritorio solo se bloquea el desplazamiento del fondo, como antes.
function useVistaMovil(fondoRef, panelRef, mensajesRef) {
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const movil = Boolean(window.matchMedia?.(CONSULTA_VISTA_MOVIL).matches);
    const body = document.body;
    const overflowPrevio = body.style.overflow;
    if (!movil) {
      body.style.overflow = "hidden";
      return () => { body.style.overflow = overflowPrevio; };
    }
    const vv = window.visualViewport;
    const fondo = fondoRef.current;
    const el = panelRef.current;
    const alCambiarTamano = () => {
      if (!vv || !fondo) return;
      const m = mensajesRef.current;
      const alFinal = m ? m.scrollHeight - m.scrollTop - m.clientHeight < 80 : false;
      fondo.style.setProperty("--qt-alto", `${Math.round(vv.height)}px`);
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      if (alFinal && m) m.scrollTop = m.scrollHeight;
    };
    const mantenerOrigen = () => { if (window.scrollY !== 0) window.scrollTo(0, 0); };
    const filtrarArrastre = (ev) => {
      if (ev.touches.length !== 1) return;
      const destino = ev.target instanceof Element ? ev.target : null;
      if (destino?.closest(".qt-mensajes")) return;
      const campo = destino?.closest("textarea");
      if (campo && campo.scrollHeight > campo.clientHeight + 1) return;
      if (ev.cancelable) ev.preventDefault();
    };
    alCambiarTamano();
    vv?.addEventListener("resize", alCambiarTamano);
    window.addEventListener("scroll", mantenerOrigen);
    el?.addEventListener("touchmove", filtrarArrastre, { passive: false });
    return () => {
      vv?.removeEventListener("resize", alCambiarTamano);
      window.removeEventListener("scroll", mantenerOrigen);
      el?.removeEventListener("touchmove", filtrarArrastre);
    };
  }, [fondoRef, panelRef, mensajesRef]);
}

export function QueTomo({ accessToken, client, userId, tema, vinos, Botella, onCerrar, onAbrirFicha, fetchImpl }) {
  const { BORDEAUX, BORDEAUX_DARK, GOLD, GOLD_SOFT, CREAM, CARD_BG, INK, MUTED, BORDER, DANGER, SERIF, SANS } = tema;
  const opciones = fetchImpl ? { fetchImpl } : undefined;
  const vinosPorId = useMemo(() => new Map((vinos || []).map((w) => [w.id, w])), [vinos]);

  const [vista, setVista] = useState("conversacion"); // conversacion | historial
  const [carga, setCarga] = useState({ fase: "cargando" }); // cargando | lista | error (con reintentar)
  const [conv, setConv] = useState(conversacionVacia);
  const [anteriorVencida, setAnteriorVencida] = useState(false);
  const [avisoLectura, setAvisoLectura] = useState(false);
  const [pendiente, setPendiente] = useState(null); // { envio, fase: enviando|comprobando|fallido, falla? }
  const [avisoEnCurso, setAvisoEnCurso] = useState(null);
  const [borrador, setBorrador] = useState("");
  const [historial, setHistorial] = useState({ fase: "inactivo", items: [] });
  const [ahora, setAhora] = useState(() => Date.now());

  const fondoRef = useRef(null);
  const panelRef = useRef(null);
  const mensajesRef = useRef(null);
  const campoRef = useRef(null);
  const ocupadoRef = useRef(false);
  const vivoRef = useRef(true);
  const medidas = useRef(new Set());
  const idsConocidos = useRef(new Set()); // conversaciones vistas (para comprobar envíos inciertos)
  useVistaMovil(fondoRef, panelRef, mensajesRef);

  const vencida = conv.forzarVencida || (conv.sesionId !== null && !estaVigente(conv.ultimaActividad, ahora));
  const ocupado = pendiente !== null && pendiente.fase !== "fallido";

  // ------------------------------------------------------------ carga y vigencia
  const aplicarConversacion = useCallback((r) => {
    const mensajes = mensajesDesdeBase(r.turnos, r.items);
    const ultima = r.turnos.reduce((m, t) => (!m || Date.parse(t.created_at) > Date.parse(m) ? t.created_at : m), null);
    setConv({ sesionId: r.sesion.id, mensajes, ultimaActividad: ultima, forzarVencida: r.sesion.status !== "active" });
    setAhora(Date.now());
  }, []);

  const cargarInicio = useCallback(async () => {
    setCarga({ fase: "cargando" });
    setAvisoLectura(false);
    const h = await leerHistorial(client, userId);
    if (!vivoRef.current) return;
    if (!h.ok) {
      // No se presenta como «sin conversaciones»: se avisa y se puede reintentar.
      setConv(conversacionVacia());
      setAvisoLectura(true);
      setCarga({ fase: "lista" });
      return;
    }
    h.sesiones.forEach((s) => idsConocidos.current.add(s.id));
    const [ultima] = resumirConversaciones(h.sesiones, h.turnos);
    if (ultima && ultima.vigente) {
      const r = await leerConversacion(client, userId, ultima.id);
      if (!vivoRef.current) return;
      if (r.ok && r.sesion) aplicarConversacion(r);
      else { setConv(conversacionVacia()); setAvisoLectura(!r.ok); }
    } else {
      setConv(conversacionVacia());
      setAnteriorVencida(Boolean(ultima));
    }
    setCarga({ fase: "lista" });
  }, [client, userId, aplicarConversacion]);

  useEffect(() => {
    vivoRef.current = true;
    cargarInicio();
    return () => { vivoRef.current = false; };
  }, [cargarInicio]);

  // Vencimiento en vivo: al cumplirse las 2 horas, o al volver a la pestaña.
  useEffect(() => {
    const ms = msHastaVencer(conv.ultimaActividad, Date.now());
    if (ms === null || conv.forzarVencida) return undefined;
    const t = setTimeout(() => setAhora(Date.now()), Math.min(ms + 1000, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [conv.ultimaActividad, conv.forzarVencida]);
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === "visible") setAhora(Date.now()); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);

  // Desplazamiento al último mensaje, solo DENTRO de la lista (scrollIntoView
  // movía también la página de fondo).
  // Al cargar una conversación entera (o volver del historial) se salta
  // directo al final; la animación suave queda para los mensajes nuevos.
  const cantidadPrevia = useRef(0);
  useEffect(() => {
    const m = mensajesRef.current;
    const previa = cantidadPrevia.current;
    cantidadPrevia.current = conv.mensajes.length;
    if (vista !== "conversacion" || !m) return;
    const reducir = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const salto = reducir || previa === 0 || conv.mensajes.length - previa > 2;
    m.scrollTo({ top: m.scrollHeight, behavior: salto ? "auto" : "smooth" });
  }, [conv.mensajes.length, pendiente, vista, avisoEnCurso]);

  // El campo crece con el texto (hasta 5 líneas) y vuelve a una línea al vaciarse.
  useEffect(() => {
    const t = campoRef.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight, 132)}px`;
  }, [borrador, vista, carga.fase]);

  // En escritorio, el foco va al campo; en el celular no (abriría el teclado).
  useEffect(() => {
    if (carga.fase === "lista" && vista === "conversacion" && window.matchMedia?.("(pointer: fine)").matches) campoRef.current?.focus();
  }, [carga.fase, vista]);

  // ------------------------------------------------------------------ medición
  const medirMostradas = (sesionId, mensaje) => {
    const ids = mensaje.recomendaciones.map((r) => r.itemId).filter(Boolean);
    const clave = `${sesionId}:${mensaje.id}`;
    if (!ids.length || medidas.current.has(clave)) return;
    medidas.current.add(clave);
    registrarEvento(accessToken, { sesionId, tipo: "shown", itemIds: ids }, opciones);
  };

  // --------------------------------------------------------------------- envío
  async function enviar(envio) {
    if (ocupadoRef.current || vencida) return;
    const texto = envio.texto ? envio.texto.trim().slice(0, MAX_TEXTO) : null;
    if (!texto && !envio.puerta) return;
    const e = { texto, puerta: envio.puerta ?? null };
    ocupadoRef.current = true;
    const contexto = {
      sesionId: conv.sesionId,
      turnosUsuarioAntes: conv.mensajes.filter((m) => m.rol === "usuario").length,
      idsPrevios: [...idsConocidos.current],
      desde: Date.now(),
    };
    setAvisoEnCurso(null);
    setPendiente({ envio: e, fase: "enviando" });
    if (texto) setBorrador("");
    try {
      const r = await enviarTurno(accessToken, { sesionId: conv.sesionId, ...e }, opciones);
      if (!vivoRef.current) return;
      const resultado = clasificarRespuesta(r);
      if (resultado === RESULTADO_ENVIO.OK) {
        const nuevos = mensajesDesdeSalida(e, r.cuerpo);
        idsConocidos.current.add(r.cuerpo.sesionId);
        setConv((c) => ({ sesionId: r.cuerpo.sesionId, mensajes: [...c.mensajes, ...nuevos], ultimaActividad: new Date().toISOString(), forzarVencida: false }));
        setAhora(Date.now());
        setAnteriorVencida(false);
        setPendiente(null);
        medirMostradas(r.cuerpo.sesionId, nuevos[1]);
        return;
      }
      if (resultado === RESULTADO_ENVIO.INCIERTO) {
        await comprobar(e, contexto);
        return;
      }
      if (resultado === RESULTADO_ENVIO.EN_CURSO) {
        setPendiente(null);
        if (texto) setBorrador(texto);
        const l = await leerConversacion(client, userId, contexto.sesionId);
        if (vivoRef.current && l.ok && l.sesion) aplicarConversacion(l);
        setAvisoEnCurso(mensajeDeFalla(resultado));
        return;
      }
      if (resultado === RESULTADO_ENVIO.VENCIDA) {
        setPendiente(null);
        if (texto) setBorrador(texto);
        setConv((c) => ({ ...c, forzarVencida: true }));
        return;
      }
      setPendiente({ envio: e, fase: "fallido", falla: { resultado, mensaje: mensajeDeFalla(resultado, r.cuerpo), reenviable: resultado === RESULTADO_ENVIO.NO_GUARDADO } });
    } finally {
      ocupadoRef.current = false;
    }
  }

  // Respuesta incierta: se busca el mensaje en la base antes de dejar reenviar.
  async function comprobar(e, contexto) {
    setPendiente({ envio: e, fase: "comprobando" });
    await new Promise((ok) => setTimeout(ok, ESPERA_COMPROBACION_MS));
    if (!vivoRef.current) return;
    const dudoso = { envio: e, fase: "fallido", falla: { resultado: RESULTADO_ENVIO.INCIERTO, mensaje: "No pudimos confirmar si tu mensaje llegó. Comprobalo antes de volver a enviarlo.", reenviable: false, contexto } };
    if (contexto.sesionId) {
      const l = await leerConversacion(client, userId, contexto.sesionId);
      if (!vivoRef.current) return;
      if (!l.ok || !l.sesion) { setPendiente(dudoso); return; }
      if (envioGuardado({ turnosUsuarioAntes: contexto.turnosUsuarioAntes, turnosDespues: l.turnos, envio: e })) {
        aplicarConversacion(l);
        setPendiente(null);
        return;
      }
    } else {
      const h = await leerHistorial(client, userId);
      if (!vivoRef.current) return;
      if (!h.ok) { setPendiente(dudoso); return; }
      const conversaciones = resumirConversaciones(h.sesiones, h.turnos);
      const id = conversacionCreadaPorEnvio({ idsPrevios: contexto.idsPrevios, conversaciones, primerosTurnos: h.turnos, envio: e, desde: contexto.desde });
      if (id) {
        const l = await leerConversacion(client, userId, id);
        if (!vivoRef.current) return;
        if (l.ok && l.sesion) { aplicarConversacion(l); setPendiente(null); return; }
        setPendiente(dudoso);
        return;
      }
    }
    setPendiente({ envio: e, fase: "fallido", falla: { resultado: RESULTADO_ENVIO.NO_GUARDADO, mensaje: "Tu mensaje no llegó a guardarse. Podés reintentarlo.", reenviable: true } });
  }

  const reintentar = () => {
    if (!pendiente) return;
    const { envio: e, falla } = pendiente;
    if (falla?.resultado === RESULTADO_ENVIO.INCIERTO && falla.contexto) {
      ocupadoRef.current = true;
      comprobar(e, falla.contexto).finally(() => { ocupadoRef.current = false; });
      return;
    }
    setPendiente(null);
    enviar(e);
  };
  const editarPendiente = () => {
    if (!pendiente) return;
    if (pendiente.envio.texto) setBorrador(pendiente.envio.texto);
    setPendiente(null);
    campoRef.current?.focus();
  };

  // ------------------------------------------------------------ nueva e historial
  const nueva = () => {
    if (ocupado) return;
    setConv(conversacionVacia());
    setPendiente(null);
    setAvisoEnCurso(null);
    setAnteriorVencida(false);
    setVista("conversacion");
    setCarga({ fase: "lista" });
  };

  const abrirHistorial = async () => {
    if (ocupado) return;
    setVista("historial");
    setHistorial((h) => ({ fase: "cargando", items: h.items }));
    const h = await leerHistorial(client, userId);
    if (!vivoRef.current) return;
    if (h.ok) h.sesiones.forEach((s) => idsConocidos.current.add(s.id));
    setHistorial(h.ok ? { fase: "lista", items: resumirConversaciones(h.sesiones, h.turnos) } : { fase: "error", items: [] });
  };

  const abrirDesdeHistorial = async (id) => {
    setVista("conversacion");
    setPendiente(null);
    setAvisoEnCurso(null);
    setAnteriorVencida(false);
    if (id === conv.sesionId) return;
    setCarga({ fase: "cargando" });
    const r = await leerConversacion(client, userId, id);
    if (!vivoRef.current) return;
    if (r.ok && r.sesion) { aplicarConversacion(r); setCarga({ fase: "lista" }); }
    else setCarga({ fase: "error", reintentar: () => abrirDesdeHistorial(id) });
  };

  const abrirFicha = (sesionId, rec) => {
    if (!estadoActualDeVino(rec.wineId, vinosPorId).existe) return;
    if (sesionId && rec.itemId) registrarEvento(accessToken, { sesionId, tipo: "selected", itemId: rec.itemId }, opciones);
    onAbrirFicha(rec.wineId);
  };

  // ------------------------------------------------------------------ estilos
  const sr = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap", border: 0 };
  const botonCabecera = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minWidth: 44, minHeight: 44, padding: "0 10px", background: "none", border: "none", borderRadius: 8, color: CREAM, cursor: "pointer", fontSize: 13.5, fontWeight: 600, fontFamily: SANS };
  const botonPrimario = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, padding: "0 18px", borderRadius: 10, border: "none", background: GOLD, color: BORDEAUX_DARK, fontWeight: 700, fontSize: 14.5, cursor: "pointer", fontFamily: SANS };
  const botonTexto = { display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, background: "none", border: "none", color: BORDEAUX, cursor: "pointer", padding: "0 2px", fontSize: 13.5, fontWeight: 600, fontFamily: SANS, textDecoration: "underline", textUnderlineOffset: 3 };
  const caja = (color, fondo) => ({ background: fondo, border: `1px solid ${color}`, color, padding: "10px 12px", borderRadius: 10, fontSize: 13.5, lineHeight: 1.45 });
  const giro = <Loader2 size={15} className="qt-giro" aria-hidden="true" />;

  // ------------------------------------------------------------------ piezas
  function Foto({ wineId, ancho }) {
    const foto = estadoActualDeVino(wineId, vinosPorId).foto;
    const marco = { width: ancho, height: Math.round((ancho * 5) / 4), borderRadius: 8, overflow: "hidden", border: `1px solid ${BORDER}`, flexShrink: 0, background: BORDEAUX };
    return (
      <div style={marco} aria-hidden="true">
        {foto ? <img src={foto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : Botella ? <Botella size={Math.round(ancho / 3)} /> : null}
      </div>
    );
  }

  function lineaStock(rec) {
    const a = estadoActualDeVino(rec.wineId, vinosPorId);
    if (!a.existe) return "Ya no está en tu cava";
    if (a.stock === null) return null;
    if (a.stock === 0) return "Hoy no te quedan botellas";
    return `Tenés ${a.stock} ${a.stock === 1 ? "botella" : "botellas"}`;
  }

  function Principal({ rec, sesionId }) {
    const v = rec.vino || {};
    const meta = [v.bodega, v.varietal, v.anada].filter(Boolean).join(" · ");
    const existe = estadoActualDeVino(rec.wineId, vinosPorId).existe;
    const stock = lineaStock(rec);
    const Contenedor = existe ? "button" : "div";
    return (
      <Contenedor
        type={existe ? "button" : undefined}
        data-testid="rec-principal"
        className={existe ? "qt-tarjeta" : undefined}
        aria-label={existe ? `Ver la ficha de ${v.nombre}` : undefined}
        onClick={existe ? () => abrirFicha(sesionId, rec) : undefined}
        style={{ display: "flex", gap: 14, width: "100%", textAlign: "left", padding: 16, background: CARD_BG, border: `1px solid ${GOLD}`, borderRadius: 14, boxShadow: "0 1px 0 rgba(184,147,74,0.25), 0 8px 24px -16px rgba(74,20,32,0.35)", cursor: existe ? "pointer" : "default", font: "inherit", color: INK }}
      >
        <Foto wineId={rec.wineId} ancho={84} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {rec.exploracion && <span style={{ display: "inline-block", marginBottom: 6, fontSize: 12, fontWeight: 700, color: BORDEAUX, background: CREAM, border: `1px solid ${GOLD}`, borderRadius: 999, padding: "1px 9px" }}>Para explorar</span>}
          <h3 style={{ margin: 0, fontFamily: SERIF, fontSize: 21, lineHeight: 1.2, color: BORDEAUX, overflowWrap: "anywhere" }}>{v.nombre}</h3>
          {meta && <p style={{ margin: "3px 0 0", fontSize: 13, color: MUTED }}>{meta}</p>}
          {rec.explicacion && <p style={{ margin: "10px 0 0", fontSize: 14.5, lineHeight: 1.5, color: INK }}>{rec.explicacion}</p>}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            {stock && <span style={{ fontSize: 12.5, color: MUTED }}>{stock}</span>}
            {existe && <span style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 13.5, fontWeight: 700, color: BORDEAUX }}>Ver ficha <ChevronRight size={16} aria-hidden="true" /></span>}
          </div>
        </div>
      </Contenedor>
    );
  }

  function Alternativa({ rec, sesionId }) {
    const v = rec.vino || {};
    const meta = [v.bodega, v.varietal, v.anada].filter(Boolean).join(" · ");
    const existe = estadoActualDeVino(rec.wineId, vinosPorId).existe;
    const stock = lineaStock(rec);
    const Contenedor = existe ? "button" : "div";
    return (
      <Contenedor
        type={existe ? "button" : undefined}
        data-testid="rec-alternativa"
        className={existe ? "qt-tarjeta" : undefined}
        aria-label={existe ? `Ver la ficha de ${v.nombre}` : undefined}
        onClick={existe ? () => abrirFicha(sesionId, rec) : undefined}
        style={{ display: "flex", gap: 12, alignItems: "center", width: "100%", textAlign: "left", padding: "10px 12px", background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 12, cursor: existe ? "pointer" : "default", font: "inherit", color: INK }}
      >
        <Foto wineId={rec.wineId} ancho={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontFamily: SERIF, fontSize: 16, color: BORDEAUX, overflowWrap: "anywhere" }}>
            {v.nombre}{rec.exploracion && <span style={{ fontFamily: SANS, fontSize: 12, color: MUTED }}> · para explorar</span>}
          </p>
          {meta && <p style={{ margin: "1px 0 0", fontSize: 12.5, color: MUTED }}>{meta}</p>}
          {rec.explicacion && <p style={{ margin: "4px 0 0", fontSize: 13.5, lineHeight: 1.45, color: INK }}>{rec.explicacion}</p>}
          {stock && <p style={{ margin: "4px 0 0", fontSize: 12, color: MUTED }}>{stock}</p>}
        </div>
        {existe && <ChevronRight size={18} color={MUTED} aria-hidden="true" style={{ flexShrink: 0 }} />}
      </Contenedor>
    );
  }

  function Mensaje({ m, sesionId }) {
    if (m.rol === "usuario") {
      return (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <p data-testid="msg-usuario" style={{ margin: 0, maxWidth: "85%", padding: "9px 14px", background: BORDEAUX, color: CREAM, borderRadius: "16px 16px 4px 16px", fontSize: 15, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {m.texto ?? m.etiqueta}
          </p>
        </div>
      );
    }
    const error = m.estado === "error";
    const [principal, ...alternativas] = m.recomendaciones;
    return (
      <div data-testid="msg-asistente" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {m.texto && (
          <p style={{ margin: 0, maxWidth: "92%", fontSize: 15, lineHeight: 1.55, color: error ? DANGER : INK, ...(error ? { borderLeft: `3px solid ${DANGER}`, paddingLeft: 10 } : {}) }}>{m.texto}</p>
        )}
        {principal && <Principal rec={principal} sesionId={sesionId} />}
        {alternativas.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>{alternativas.length === 1 ? "Otra opción" : "Otras opciones"}</p>
            {alternativas.map((r) => <Alternativa key={r.itemId || r.posicion} rec={r} sesionId={sesionId} />)}
          </div>
        )}
        {m.avisos.map((a) => (
          <p key={a.codigo} style={{ margin: 0, display: "flex", gap: 6, alignItems: "flex-start", fontSize: 12.5, color: MUTED }}>
            <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" /> {a.texto}
          </p>
        ))}
      </div>
    );
  }

  function Pendiente() {
    const { envio: e, fase, falla } = pendiente;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <p data-testid="msg-pendiente" style={{ margin: 0, maxWidth: "85%", padding: "9px 14px", background: BORDEAUX, color: CREAM, opacity: fase === "fallido" ? 0.6 : 0.8, borderRadius: "16px 16px 4px 16px", fontSize: 15, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {e.texto ?? SUGERENCIAS.find((s) => s.puerta === e.puerta)?.etiqueta ?? e.puerta}
          </p>
          {fase === "fallido" && (
            <div data-testid="envio-fallido" role="alert" style={{ maxWidth: "85%", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
              <p style={{ margin: 0, fontSize: 13, color: DANGER, textAlign: "right" }}>{falla.mensaje}</p>
              <div style={{ display: "flex", gap: 16 }}>
                {e.texto && <button type="button" onClick={editarPendiente} style={{ ...botonTexto, color: MUTED }}><PencilLine size={14} aria-hidden="true" /> Editar</button>}
                {(falla.reenviable || falla.resultado === RESULTADO_ENVIO.INCIERTO) && (
                  <button type="button" onClick={reintentar} style={botonTexto}>
                    <RotateCcw size={14} aria-hidden="true" /> {falla.resultado === RESULTADO_ENVIO.INCIERTO ? "Comprobar de nuevo" : "Reintentar"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        {fase !== "fallido" && (
          <p data-testid="estado-enviando" style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: MUTED }}>
            {giro} {fase === "comprobando" ? "Comprobando si tu mensaje llegó…" : e.puerta === "cellar" && !e.texto ? "Buscando en tu cava…" : "Pensando la respuesta…"}
          </p>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------------ vistas
  const nuevaVacia = conv.sesionId === null && conv.mensajes.length === 0 && !pendiente;
  const sugerencias = sugerenciasDisponibles(conv.mensajes);

  const vistaConversacion = (
    <>
      <div ref={mensajesRef} className="qt-mensajes" role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversación">
        <div className="qt-columna">
          <p data-testid="aviso-vigencia" style={{ margin: 0, display: "flex", gap: 7, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.45, color: MUTED }}>
            <Clock size={14} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" /> {AVISO_VIGENCIA}
          </p>

          {avisoLectura && (
            <div data-testid="aviso-lectura" style={{ ...caja(DANGER, "#F5E6E1"), display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <span>No pudimos recuperar tus conversaciones anteriores.</span>
              <button type="button" onClick={cargarInicio} style={{ ...botonTexto, color: DANGER }}><RotateCcw size={14} aria-hidden="true" /> Reintentar</button>
            </div>
          )}

          {carga.fase === "cargando" && (
            <p data-testid="estado-cargando" style={{ margin: "48px 0", display: "flex", justifyContent: "center", alignItems: "center", gap: 10, fontSize: 14, color: MUTED }}>{giro} Cargando la conversación…</p>
          )}
          {carga.fase === "error" && (
            <div data-testid="estado-error-conversacion" style={{ ...caja(DANGER, "#F5E6E1"), display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <span>No pudimos abrir esta conversación.</span>
              <span style={{ display: "flex", gap: 16 }}>
                <button type="button" onClick={carga.reintentar} style={{ ...botonTexto, color: DANGER }}><RotateCcw size={14} aria-hidden="true" /> Reintentar</button>
                <button type="button" onClick={abrirHistorial} style={{ ...botonTexto, color: DANGER }}>Volver al historial</button>
              </span>
            </div>
          )}

          {carga.fase === "lista" && nuevaVacia && (
            <div data-testid="bienvenida" style={{ padding: "28px 0 8px" }}>
              <h2 style={{ margin: 0, fontFamily: SERIF, fontWeight: 400, fontSize: 28, lineHeight: 1.15, color: BORDEAUX }}>¿Qué tomamos hoy?</h2>
              <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.5, color: INK, maxWidth: 440 }}>Por ahora elijo entre las botellas que tenés disponibles en tu cava.</p>
              {anteriorVencida && (
                <p data-testid="aviso-anterior-vencida" style={{ margin: "14px 0 0", fontSize: 13.5, color: MUTED }}>
                  Tu conversación anterior se cerró por inactividad.{" "}
                  <button type="button" onClick={abrirHistorial} style={{ ...botonTexto, minHeight: 0, fontSize: 13.5 }}>Ver historial</button>
                </p>
              )}
            </div>
          )}

          {carga.fase === "lista" && conv.mensajes.map((m) => <Mensaje key={m.id} m={m} sesionId={conv.sesionId} />)}
          {carga.fase === "lista" && pendiente && <Pendiente />}
          {avisoEnCurso && <div data-testid="aviso-en-curso" role="status" style={caja(BORDEAUX, CARD_BG)}>{avisoEnCurso}</div>}
        </div>
      </div>

      {carga.fase === "lista" && (vencida ? (
        <div className="qt-pie" data-testid="conversacion-vencida">
          <div className="qt-columna" style={{ gap: 10 }}>
            <p role="status" style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: INK }}>
              Esta conversación se cerró tras 2 horas sin actividad. Podés seguir consultándola desde el historial.
            </p>
            <div><button type="button" onClick={nueva} style={botonPrimario}><SquarePen size={16} aria-hidden="true" /> Empezar una conversación nueva</button></div>
          </div>
        </div>
      ) : (
        <form
          className="qt-pie"
          onSubmit={(ev) => { ev.preventDefault(); enviar({ texto: borrador }); }}
        >
          <div className="qt-columna" style={{ gap: 8 }}>
            {sugerencias.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} aria-label="Sugerencias">
              {sugerencias.map((s) => (
                <button key={s.puerta} type="button" disabled={ocupado} onClick={() => enviar({ puerta: s.puerta })} className="qt-sugerencia"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, padding: "0 14px", borderRadius: 999, border: `1px solid ${GOLD_SOFT}`, background: CARD_BG, color: BORDEAUX, fontSize: 13.5, fontWeight: 600, cursor: ocupado ? "default" : "pointer", opacity: ocupado ? 0.55 : 1, fontFamily: SANS }}>
                  <Wine size={14} aria-hidden="true" /> {s.etiqueta}
                </button>
              ))}
            </div>
            )}
            <div style={{ display: "flex", alignItems: "flex-end", gap: 8, background: CARD_BG, border: `1px solid ${BORDER}`, borderRadius: 16, padding: "6px 6px 6px 14px" }} className="qt-campo">
              <label htmlFor="qt-mensaje" style={sr}>Tu mensaje</label>
              <textarea
                id="qt-mensaje"
                ref={campoRef}
                rows={1}
                value={borrador}
                maxLength={MAX_TEXTO}
                enterKeyHint="send"
                placeholder="Escribí tu mensaje"
                onChange={(ev) => setBorrador(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); enviar({ texto: borrador }); }
                }}
                style={{ flex: 1, boxSizing: "border-box", minHeight: 36, maxHeight: 132, resize: "none", border: "none", outline: "none", background: "transparent", padding: "7px 0", fontSize: 16, lineHeight: 1.4, color: INK, fontFamily: SANS }}
              />
              <button type="submit" aria-label="Enviar" disabled={ocupado || !borrador.trim()}
                style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 12, border: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", background: ocupado || !borrador.trim() ? BORDER : GOLD, color: BORDEAUX_DARK, cursor: ocupado || !borrador.trim() ? "default" : "pointer" }}>
                {ocupado ? giro : <SendHorizontal size={19} aria-hidden="true" />}
              </button>
            </div>
            {borrador.length > MAX_TEXTO - 100 && <p style={{ margin: 0, fontSize: 12, color: MUTED, textAlign: "right" }}>{borrador.length}/{MAX_TEXTO}</p>}
          </div>
        </form>
      ))}
    </>
  );

  const vistaHistorial = (
    <div className="qt-mensajes">
      <div className="qt-columna">
        {historial.fase === "cargando" && <p data-testid="historial-cargando" style={{ margin: "40px 0", display: "flex", justifyContent: "center", alignItems: "center", gap: 10, fontSize: 14, color: MUTED }}>{giro} Cargando tus conversaciones…</p>}
        {historial.fase === "error" && (
          <div data-testid="historial-error" style={{ ...caja(DANGER, "#F5E6E1"), display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
            <span>No pudimos cargar tus conversaciones.</span>
            <button type="button" onClick={abrirHistorial} style={{ ...botonTexto, color: DANGER }}><RotateCcw size={14} aria-hidden="true" /> Reintentar</button>
          </div>
        )}
        {historial.fase === "lista" && historial.items.length === 0 && (
          <p data-testid="historial-vacio" style={{ margin: "40px 0", textAlign: "center", fontSize: 14.5, color: MUTED }}>Todavía no tenés conversaciones anteriores.</p>
        )}
        {historial.fase === "lista" && historial.items.length > 0 && (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {historial.items.map((c) => {
              const actual = c.id === conv.sesionId;
              return (
                <li key={c.id}>
                  <button type="button" data-testid="historial-item" onClick={() => abrirDesdeHistorial(c.id)} className="qt-tarjeta"
                    style={{ width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", background: actual ? CARD_BG : "transparent", border: `1px solid ${actual ? GOLD_SOFT : BORDER}`, borderRadius: 12, cursor: "pointer", font: "inherit", color: INK }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontFamily: SERIF, fontSize: 16, color: BORDEAUX, overflowWrap: "anywhere" }}>{c.titulo}</span>
                      <span style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 3, fontSize: 12.5, color: MUTED }}>
                        <span>{fechaLegible(c.ultimaActividad)}</span>
                        <span style={{ color: c.vigente ? BORDEAUX : MUTED, fontWeight: c.vigente ? 700 : 400 }}>{actual ? "Actual" : c.vigente ? "Vigente" : "Cerrada"}</span>
                      </span>
                    </span>
                    <ChevronRight size={18} color={MUTED} aria-hidden="true" style={{ flexShrink: 0 }} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  const css = `
    /* Celular: vista de pantalla completa (la cava está oculta). La altura es
       la de la zona visible (teclado incluido); sin corrimientos por JS. */
    .qt-fondo { position: fixed; top: 0; left: 0; right: 0; z-index: 40; height: 100vh; height: 100dvh; height: var(--qt-alto, 100dvh);
      background: ${CREAM}; }
    .qt-panel { position: absolute; inset: 0;
      display: flex; flex-direction: column; background: ${CREAM}; color: ${INK}; font-family: ${SANS}; overflow: hidden; }
    .qt-cabecera { padding-top: calc(6px + env(safe-area-inset-top, 0px)) !important;
      padding-left: max(16px, env(safe-area-inset-left, 0px)) !important; padding-right: max(6px, env(safe-area-inset-right, 0px)) !important; }
    .qt-mensajes { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 16px 16px 20px; -webkit-overflow-scrolling: touch;
      padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
    /* Siempre 1 px más alta que la lista: la lista siempre «se desplaza», así
       que overscroll-behavior la contiene aunque haya pocos mensajes. */
    .qt-columna { max-width: 640px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; min-height: calc(100% + 1px); }
    .qt-pie { border-top: 1px solid ${BORDER}; background: ${CREAM}; padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
      padding-left: max(12px, env(safe-area-inset-left, 0px)); padding-right: max(12px, env(safe-area-inset-right, 0px)); }
    .qt-campo:focus-within { border-color: ${GOLD} !important; box-shadow: 0 0 0 3px rgba(184,147,74,0.18); }
    .qt-panel button:focus-visible, .qt-panel a:focus-visible { outline: 2px solid ${GOLD}; outline-offset: 2px; }
    .qt-cabecera button:focus-visible { outline-color: ${GOLD_SOFT}; }
    .qt-cabecera button:hover { background: rgba(246,239,228,0.1); }
    .qt-tarjeta { transition: border-color 0.15s ease, background-color 0.15s ease; }
    .qt-tarjeta:hover { border-color: ${GOLD} !important; }
    .qt-etiqueta { display: none; }
    .qt-giro { animation: qt-giro 0.8s linear infinite; }
    @keyframes qt-giro { to { transform: rotate(360deg); } }
    @media (min-width: 560px) { .qt-etiqueta { display: inline; } }
    @media (min-width: 760px) and (min-height: 600px) {
      .qt-fondo { bottom: 0; height: auto; background: rgba(43,33,28,0.55); }
      .qt-columna { min-height: 0; }
      .qt-cabecera { padding: 6px 6px 6px 16px !important; }
      .qt-panel { position: relative; inset: auto; margin: 24px auto; max-width: 720px;
        height: min(880px, calc(100vh - 48px)); border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,0.25); }
      .qt-mensajes { padding: 20px 28px 24px; }
      .qt-pie { padding: 12px 28px 16px; }
    }
    @media (prefers-reduced-motion: reduce) { .qt-giro { animation: none; } .qt-tarjeta { transition: none; } }
  `;

  return (
    <div ref={fondoRef} className="qt-fondo" onClick={onCerrar}>
      <div ref={panelRef} className="qt-panel" role="dialog" aria-modal="true" aria-labelledby="qt-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="qt-cabecera" style={{ background: `linear-gradient(135deg, ${BORDEAUX} 0%, ${BORDEAUX_DARK} 100%)`, padding: "6px 6px 6px 16px", display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {vista === "historial" ? (
            <>
              <button type="button" onClick={() => setVista("conversacion")} style={{ ...botonCabecera, marginLeft: -10 }} aria-label="Volver a la conversación">
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
              <h2 id="qt-titulo" style={{ margin: 0, flex: 1, fontFamily: SERIF, fontWeight: 400, fontSize: 21, color: CREAM }}>Historial</h2>
            </>
          ) : (
            <>
              <h2 id="qt-titulo" style={{ margin: 0, flex: 1, fontFamily: SERIF, fontWeight: 400, fontSize: 22, color: CREAM }}>¿Qué tomo?</h2>
              <button type="button" data-testid="abrir-historial" onClick={abrirHistorial} disabled={ocupado} aria-label="Historial" title="Historial" style={{ ...botonCabecera, opacity: ocupado ? 0.5 : 1 }}>
                <History size={19} aria-hidden="true" /><span className="qt-etiqueta">Historial</span>
              </button>
              <button type="button" data-testid="nueva-conversacion" onClick={nueva} disabled={ocupado} aria-label="Nueva conversación" title="Nueva conversación" style={{ ...botonCabecera, opacity: ocupado ? 0.5 : 1 }}>
                <SquarePen size={18} aria-hidden="true" /><span className="qt-etiqueta">Nueva</span>
              </button>
            </>
          )}
          <button type="button" onClick={onCerrar} aria-label="Cerrar" title="Cerrar" style={botonCabecera}><X size={21} aria-hidden="true" /></button>
        </div>
        {vista === "historial" ? vistaHistorial : vistaConversacion}
        <style>{css}</style>
      </div>
    </div>
  );
}
