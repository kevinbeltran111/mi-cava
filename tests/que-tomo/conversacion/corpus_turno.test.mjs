// =============================================================================
// Etapa 7.4-B2.1: el corpus contra el ENDPOINT real (acción «turno»), con el
// doble de Supabase en memoria y un intérprete doble determinista (sin IA).
// =============================================================================
// * Las 8 invariantes se verifican en TODOS los turnos de los 30 casos,
//   también en los que todavía no corresponden a B2.1: 0 violaciones.
// * Aceptación de B2.1 (lo que puede cumplirse sin IA ni bloques
//   posteriores): QT-02, QT-11 (editor), QT-12 y QT-16.
// * El resto del corpus queda para B2.3-B2.5, B3, B4 y B5: hoy esos turnos
//   se responden de forma informativa o degradada, sin violar nada.
// =============================================================================
import { test } from "node:test";
import assert from "node:assert/strict";
import { crearHandler } from "../../../api/que-tomo.js";
import { crearBase, resFalsa, ENTORNO } from "../supabase_en_memoria.mjs";
import { CASOS, PERFILES } from "./corpus.mjs";
import { ejecutarCorpus } from "./arnes.mjs";

export const ACEPTACION_B2_1 = Object.freeze(["QT-02", "QT-11", "QT-12", "QT-16"]);

// Intérprete doble: solo las frases que B2.1 puede atender; el resto se
// degrada (sin IA no se interpreta texto).
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[¿¡?!.]/g, "").trim();
const DOBLE = {
  "que abro de mi cava": { intenciones: ["elegir"], puerta: "cellar" },
  "que abro hoy": { intenciones: ["elegir"], puerta: "cellar" },
  "que es un vino de guarda": { intenciones: ["aprender"], puerta: null },
};
async function interpreteDoble({ texto }) {
  const d = DOBLE[norm(texto)];
  return d ? { ok: true, valor: { version: 1, requiereAclaracion: false, ...d } } : { ok: false, motivo: "sin_coincidencia" };
}

// Perfil del corpus → escenario del doble en memoria.
function escenarioDe(perfil) {
  return {
    rol: perfil.rol,
    preferencias: perfil.preferencias
      ? {
          onboarding_status: "completed", wine_types_answer: "answered", preferred_wine_types: perfil.preferencias.tipos,
          exploration_open: true, preferred_grapes: perfil.preferencias.variedades, knowledge_level: "intermediate",
          updated_at: "2026-11-15T10:00:00Z",
        }
      : null,
    vinos: perfil.vinos.map((w) => ({
      id: w.id, nombre: w.nombre, varietal: w.varietal, stock: w.stock, favorito: w.favorito,
      puntuaciones: [...(w.puntuaciones || []), ...Array(w.experienciasSinPuntuar || 0).fill(null)],
    })),
  };
}

async function correr() {
  const estados = [];
  const bases = new Map();
  const reporte = await ejecutarCorpus({
    casos: CASOS,
    perfiles: PERFILES,
    async ejecutarTurno({ caso, perfil, turno, historial }) {
      if (!bases.has(caso.id)) {
        const base = crearBase(escenarioDe(perfil));
        if (perfil.lecturaFalla) base.fallar("wines:select");
        bases.set(caso.id, base);
      }
      const base = bases.get(caso.id);
      const sesionId = historial[historial.length - 1]?.salida?.sesionId ?? null;
      const res = resFalsa();
      await crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente, interprete: interpreteDoble })(
        { method: "POST", headers: { authorization: "Bearer token-bueno" }, body: { accion: "turno", texto: turno, ...(sesionId ? { sesionId } : {}) } },
        res,
      );
      estados.push({ caso: caso.id, codigo: res.codigo, codigoError: res.cuerpo?.codigo });
      return res.cuerpo;
    },
  });
  return { reporte, estados, bases };
}

test("corpus completo contra el endpoint: 0 violaciones de invariantes, sin errores y todo turno responde 200", async () => {
  const { reporte, estados } = await correr();
  const errores = reporte.casos.filter((c) => c.error).map((c) => `${c.id}: ${c.error}`);
  assert.deepEqual(errores, []);
  const violaciones = reporte.casos.flatMap((c) => c.invariantes.map((x) => `${c.id} t${x.turno}: ${x.invariante} (${x.detalle})`));
  assert.deepEqual(violaciones, []);
  assert.equal(reporte.resumen.violacionesDeInvariantes, 0);
  const no200 = estados.filter((e) => e.codigo !== 200).map((e) => `${e.caso}: ${e.codigo} ${e.codigoError}`);
  assert.deepEqual(no200, []);
});

test("aceptación de B2.1: QT-02, QT-11, QT-12 y QT-16 cumplen lo esperado", async () => {
  const { reporte } = await correr();
  for (const id of ACEPTACION_B2_1) {
    const c = reporte.casos.find((x) => x.id === id);
    assert.ok(c, id);
    assert.deepEqual(c.esperado, [], `${id}: ${c.esperado.join("; ")}`);
  }
});

test("ningún caso ejecutó acciones ni escribió consumos, stock o conocimiento", async () => {
  const { bases } = await correr();
  for (const [id, base] of bases) {
    assert.ok(!base.escrituras.some((w) => ["consumos", "wine_privado", "user_knowledge", "recommendation_events"].includes(w.tabla)), id);
  }
});
