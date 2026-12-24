// Publicación inicial de «¿Qué tomo?» sin IA: aunque el entorno tuviera la IA
// configurada por completo (QT_IA_HABILITADA, modelos, precios y clave), el
// handler publicado no llama a ningún proveedor. Cubre también los pedidos
// directos al endpoint con texto, que la interfaz ya no envía.
import { test } from "node:test";
import assert from "node:assert/strict";
import handlerPublicado, { crearHandler } from "../../api/que-tomo.js";
import { leerConfiguracionIA } from "../../api/_ia/configuracion.js";
import { crearBase, resFalsa, ENTORNO } from "./supabase_en_memoria.mjs";
import { ENTORNO_HABILITADO } from "./ia/doble_proveedor.mjs";

test("con la IA configurada en el entorno, el handler no hace ninguna llamada externa ni registra uso", async () => {
  const entorno = { ...ENTORNO_HABILITADO, ...ENTORNO };
  assert.equal(leerConfiguracionIA(entorno).habilitada, true, "control: la configuración sería válida");
  assert.equal(typeof handlerPublicado, "function");
  const original = globalThis.fetch;
  let llamadas = 0;
  globalThis.fetch = async () => { llamadas += 1; throw new Error("no debería llamarse"); };
  try {
    const base = crearBase({ vinos: [{ id: "c7425000-0000-0000-0000-000000000001", nombre: "PRUEBA Malbec", varietal: "Malbec", stock: 1 }] });
    const handler = crearHandler({ entorno, crearCliente: base.crearCliente });
    for (const [cuerpo, estado] of [
      [{ puerta: "cellar" }, "ok"],
      [{ texto: "Un tinto para el asado" }, "degradado"],
      [{ texto: "¿Qué es un vino de guarda?" }, "degradado"],
      [{ texto: "Elegí vos", puerta: "cellar" }, "degradado"],
    ]) {
      const res = resFalsa();
      await handler({ method: "POST", headers: { authorization: "Bearer token-bueno" }, body: { accion: "turno", ...cuerpo } }, res);
      assert.deepEqual([res.codigo, res.cuerpo.estado], [200, estado], JSON.stringify(cuerpo));
    }
    const turnos = base.tablas.recommendation_turns.filter((t) => t.role === "assistant");
    assert.equal(turnos.length, 4);
    assert.ok(turnos.every((t) => !t.ai_calls && !Number(t.cost_usd)), "sin uso de IA registrado");
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(llamadas, 0);
});
