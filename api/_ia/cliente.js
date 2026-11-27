// =============================================================================
// Etapa 7.4 — B1: cliente de IA del servidor para «¿Qué tomo?».
// =============================================================================
// Única puerta de salida hacia el proveedor (Anthropic Messages API). Reglas:
//   * nunca lanza: todo resultado es { ok: true, ... } o { ok: false, codigo,
//     degradar: true, ... }. Ante cualquier fallo el llamador usa el flujo
//     sin IA (motorCellar y textos deterministas);
//   * tiempo límite por llamada, tope de tokens de salida por tarea, tope de
//     caracteres de entrada y tope de llamadas por turno;
//   * SIN herramientas: un pedido con `herramientas` / `tools` se rechaza
//     (fuera de alcance: búsqueda web, catálogo externo);
//   * no registra ni devuelve el contenido enviado o recibido del proveedor
//     en caso de error. `registro` solo trae métricas (tarea, modelo, tokens,
//     costo, latencia, estado, código) para recommendation_turns;
//   * la cuota por usuario y el tope global se verifican ANTES (limites.js +
//     uso.js), con verificarCuota().
//
// Pruebas: inyectar `fetchImpl` (doble) y `ahora`. Ninguna prueba de B1 hace
// llamadas reales.
// =============================================================================

import { leerConfiguracionIA, TAREAS } from "./configuracion.js";
import { costoDeLlamada, evaluarCuota, crearPresupuestoTurno } from "./limites.js";

export const URL_MENSAJES = "https://api.anthropic.com/v1/messages";
export const VERSION_API = "2023-06-01";

export const CODIGOS_IA = Object.freeze({
  PEDIDO_INVALIDO: "ia_pedido_invalido",
  ENTRADA_EXCEDIDA: "ia_entrada_excedida",
  LLAMADAS_EXCEDIDAS: "ia_llamadas_por_turno_excedidas",
  TIEMPO_AGOTADO: "ia_tiempo_agotado",
  CREDENCIAL_RECHAZADA: "ia_credencial_rechazada",
  LIMITE_PROVEEDOR: "ia_limite_proveedor",
  PROVEEDOR_NO_DISPONIBLE: "ia_proveedor_no_disponible",
  PEDIDO_RECHAZADO: "ia_pedido_rechazado",
  RED: "ia_error_de_red",
  RESPUESTA_INVALIDA: "ia_respuesta_invalida",
  RESPUESTA_TRUNCADA: "ia_respuesta_truncada",
});

const ROLES = new Set(["user", "assistant"]);

function conTiempoLimite(fetchImpl, url, opciones, ms) {
  const controlador = new AbortController();
  const t = setTimeout(() => controlador.abort(), ms);
  return fetchImpl(url, { ...opciones, signal: controlador.signal }).finally(() => clearTimeout(t));
}

// Texto de un bloque JSON: admite el JSON solo o envuelto en ```json ... ```.
export function extraerJson(texto) {
  const t = String(texto ?? "").trim();
  const cerco = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t);
  try {
    return { ok: true, valor: JSON.parse(cerco ? cerco[1] : t) };
  } catch {
    return { ok: false };
  }
}

function validarPedido(p) {
  if (!p || typeof p !== "object") return "Pedido vacío.";
  if ("herramientas" in p || "tools" in p) return "El cliente no admite herramientas.";
  if (!TAREAS.includes(p.tarea)) return "Tarea no válida.";
  if (typeof p.sistema !== "string" || !p.sistema.trim()) return "Falta el mensaje de sistema.";
  if (!Array.isArray(p.mensajes) || !p.mensajes.length) return "Faltan mensajes.";
  for (const m of p.mensajes) {
    if (!m || !ROLES.has(m.rol) || typeof m.texto !== "string" || !m.texto.trim()) return "Mensaje no válido.";
  }
  if (p.mensajes[0].rol !== "user") return "El primer mensaje debe ser del usuario.";
  if (p.formato !== undefined && p.formato !== "texto" && p.formato !== "json") return "Formato no válido.";
  if (p.validar !== undefined && typeof p.validar !== "function") return "validar debe ser una función.";
  if (p.validar && p.formato !== "json") return "validar solo aplica al formato json.";
  return null;
}

// deps: { entorno, fetchImpl, ahora }
export function crearClienteIA(deps = {}) {
  const { entorno = process.env, fetchImpl = globalThis.fetch, ahora = () => Date.now() } = deps;
  const config = leerConfiguracionIA(entorno);

  const base = (tarea, modelo) => ({ tarea, modelo, tokensEntrada: 0, tokensSalida: 0, tokensCacheLectura: 0, tokensCacheEscritura: 0, costoUsd: 0, latenciaMs: 0 });
  const falla = (codigo, registro, extra = {}) => ({ ok: false, codigo, degradar: true, registro: { ...registro, estado: "error", codigo }, ...extra });

  return {
    habilitada: config.habilitada,
    motivoDeshabilitada: config.habilitada ? null : config.motivo,
    limites: config.limites,

    // uso: lo que devuelve uso.js (o null si no se pudo leer).
    verificarCuota(uso) {
      if (!config.habilitada) return { permitido: false, codigo: config.motivo, avisoGlobal: false };
      return evaluarCuota(uso, config.limites);
    },

    nuevoTurno() {
      return crearPresupuestoTurno(config.limites);
    },

    // pedido: { tarea, sistema, mensajes: [{ rol, texto }], formato?, validar? }
    // presupuesto: el de nuevoTurno() (obligatorio: toda llamada pertenece a
    // un turno).
    async llamar(pedido, presupuesto) {
      const tarea = TAREAS.includes(pedido?.tarea) ? pedido.tarea : null;
      if (!config.habilitada) {
        return { ok: false, codigo: config.motivo, degradar: true, registro: null };
      }
      const modelo = tarea ? config.modelos[tarea] : null;
      const reg = base(tarea, modelo);
      const error = validarPedido(pedido);
      if (error) return falla(CODIGOS_IA.PEDIDO_INVALIDO, reg, { detalle: error });
      if (!presupuesto || typeof presupuesto.consumir !== "function") {
        return falla(CODIGOS_IA.PEDIDO_INVALIDO, reg, { detalle: "Falta el presupuesto del turno." });
      }

      const caracteres = pedido.sistema.length + pedido.mensajes.reduce((n, m) => n + m.texto.length, 0);
      if (caracteres > config.limites.maxCaracteresEntrada) return falla(CODIGOS_IA.ENTRADA_EXCEDIDA, reg);
      if (!presupuesto.consumir()) return falla(CODIGOS_IA.LLAMADAS_EXCEDIDAS, reg);

      const maxTokens = tarea === "interprete" ? config.limites.maxTokensInterprete : config.limites.maxTokensRedactor;
      const cuerpo = {
        model: modelo,
        max_tokens: maxTokens,
        system: pedido.sistema,
        messages: pedido.mensajes.map((m) => ({ role: m.rol, content: m.texto })),
      };

      const inicio = ahora();
      let r;
      try {
        r = await conTiempoLimite(fetchImpl, URL_MENSAJES, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": config.clave, "anthropic-version": VERSION_API },
          body: JSON.stringify(cuerpo),
        }, config.limites.tiempoLimiteMs);
      } catch (e) {
        reg.latenciaMs = ahora() - inicio;
        return falla(e?.name === "AbortError" ? CODIGOS_IA.TIEMPO_AGOTADO : CODIGOS_IA.RED, reg);
      }
      reg.latenciaMs = ahora() - inicio;

      if (!r.ok) {
        const s = r.status;
        const codigo = s === 401 || s === 403 ? CODIGOS_IA.CREDENCIAL_RECHAZADA
          : s === 429 ? CODIGOS_IA.LIMITE_PROVEEDOR
            : s >= 500 ? CODIGOS_IA.PROVEEDOR_NO_DISPONIBLE
              : CODIGOS_IA.PEDIDO_RECHAZADO;
        return falla(codigo, reg, { status: s });
      }

      let datos;
      try {
        datos = await r.json();
      } catch {
        return falla(CODIGOS_IA.RESPUESTA_INVALIDA, reg);
      }

      // Uso informado por el proveedor (se registra aunque la respuesta no
      // sirva: el gasto existió).
      const u = datos?.usage || {};
      const entero = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
      reg.tokensEntrada = entero(u.input_tokens);
      reg.tokensSalida = entero(u.output_tokens);
      reg.tokensCacheLectura = entero(u.cache_read_input_tokens);
      reg.tokensCacheEscritura = entero(u.cache_creation_input_tokens);
      reg.costoUsd = costoDeLlamada({ modelo, ...reg }, config.precios) ?? 0;

      const bloques = Array.isArray(datos?.content) ? datos.content : null;
      if (!bloques) return falla(CODIGOS_IA.RESPUESTA_INVALIDA, reg);
      const texto = bloques.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("");
      if (datos.stop_reason === "max_tokens") return falla(CODIGOS_IA.RESPUESTA_TRUNCADA, reg);
      if (!texto.trim()) return falla(CODIGOS_IA.RESPUESTA_INVALIDA, reg);

      if (pedido.formato === "json") {
        const j = extraerJson(texto);
        if (!j.ok) return falla(CODIGOS_IA.RESPUESTA_INVALIDA, reg);
        let valor = j.valor;
        if (pedido.validar) {
          let v;
          try {
            v = pedido.validar(valor);
          } catch {
            v = { ok: false };
          }
          if (!v?.ok) return falla(CODIGOS_IA.RESPUESTA_INVALIDA, reg, { errores: Array.isArray(v?.errores) ? v.errores.slice(0, 10) : [] });
          valor = v.valor;
        }
        return { ok: true, valor, registro: { ...reg, estado: "ok", codigo: null } };
      }
      return { ok: true, texto: texto.trim(), registro: { ...reg, estado: "ok", codigo: null } };
    },
  };
}
