// Etapa 7.4-B1: doble del proveedor de IA. Reemplaza `fetch`; nunca sale a
// la red. Cada respuesta es una función (pedido) → Response simulada, o un
// objeto { lanzar } / { demorarMs }.
export const ENTORNO_HABILITADO = Object.freeze({
  QT_IA_HABILITADA: "true",
  ANTHROPIC_API_KEY: "clave-de-prueba-no-real",
  QT_IA_MODELO_INTERPRETE: "modelo-interprete-prueba",
  QT_IA_MODELO_REDACTOR: "modelo-redactor-prueba",
  QT_IA_PRECIOS: JSON.stringify({
    "modelo-interprete-prueba": { entrada: 1, salida: 5 },
    "modelo-redactor-prueba": { entrada: 3, salida: 15, cacheLectura: 0.3 },
  }),
});

export function respuestaTexto(texto, { usage = { input_tokens: 1000, output_tokens: 200 }, stop = "end_turn" } = {}) {
  return { status: 200, cuerpo: { content: [{ type: "text", text: texto }], stop_reason: stop, usage } };
}

export function crearDobleProveedor(respuestas = []) {
  const llamadas = [];
  const cola = [...respuestas];
  async function fetchImpl(url, opciones = {}) {
    const cuerpo = JSON.parse(opciones.body);
    llamadas.push({ url, headers: opciones.headers, cuerpo });
    const r = cola.shift();
    if (!r) throw new Error("El doble no tiene más respuestas configuradas");
    if (r.lanzar) throw r.lanzar;
    if (r.demorarMs) {
      // Respeta el AbortSignal como fetch real.
      await new Promise((resolver, rechazar) => {
        const t = setTimeout(resolver, r.demorarMs);
        opciones.signal?.addEventListener("abort", () => {
          clearTimeout(t);
          rechazar(Object.assign(new Error("abortado"), { name: "AbortError" }));
        });
      });
    }
    const { status = 200, cuerpo: c = {}, jsonInvalido = false } = r;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (jsonInvalido) throw new SyntaxError("json");
        return c;
      },
    };
  }
  return { fetchImpl, llamadas };
}
