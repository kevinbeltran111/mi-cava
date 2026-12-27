// 7.4-B2.3: dobles deterministas del evaluador de encaje (sin IA).
import { posicionesConRazon } from "../../api/_que-tomo/evaluacion.js";

// Respuesta VÁLIDA a partir de una letra por fila. razon(fila) → texto.
export function respuestaDe(entrada, letraDe, { criterio = "presente", razon = (f) => `Por su estilo, ${f[3] ?? "este vino"} acompaña bien lo pedido.` } = {}) {
  const e = entrada.vinos.map((f) => letraDe(f)).join("");
  const r = criterio === "presente" ? posicionesConRazon(e).map((n) => [n, razon(entrada.vinos[n - 1])]) : [];
  return { v: 1, c: criterio, e, r };
}

// Evaluador doble por varietal: { "Pinot": "A", "Malbec": "B" }; el resto N.
// Registra las entradas recibidas (para verificar qué sale al «modelo»).
export function evaluadorPorVarietal(mapa, opciones = {}) {
  const llamadas = [];
  const evaluador = async (entrada) => {
    llamadas.push(JSON.parse(JSON.stringify(entrada)));
    const letraDe = (f) => {
      for (const [k, l] of Object.entries(mapa)) if (String(f[3] ?? "").includes(k) || String(f[1] ?? "").includes(k)) return l;
      return opciones.resto ?? "N";
    };
    return { ok: true, valor: respuestaDe(entrada, letraDe, opciones) };
  };
  return { evaluador, llamadas };
}

// Evaluador doble que devuelve exactamente `valor` (o lo construye con la
// entrada), para respuestas manipuladas.
export function evaluadorFijo(valorOFn) {
  const llamadas = [];
  const evaluador = async (entrada) => {
    llamadas.push(entrada);
    return { ok: true, valor: typeof valorOFn === "function" ? valorOFn(entrada) : valorOFn };
  };
  return { evaluador, llamadas };
}

export const evaluadorQueLanza = async () => { throw new Error("falla simulada"); };
export const evaluadorNoDisponible = (codigo = "ia_tiempo_agotado") => async () => ({ ok: false, codigo, registro: null });
