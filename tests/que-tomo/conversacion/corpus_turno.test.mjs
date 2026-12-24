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
import { CASOS, PERFILES, V } from "./corpus.mjs";
import { ejecutarCorpus } from "./arnes.mjs";
import { respuestaDe, evaluadorFijo, evaluadorQueLanza } from "../evaluacion_dobles.mjs";
import { verificarInvariantes } from "./invariantes.mjs";
import { respondedorDoble, respondedorConFalla, general, GUARDA } from "../preguntas_dobles.mjs";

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

async function correr({ evaluador, respondedor, interprete = interpreteDoble } = {}) {
  const estados = [];
  const bases = new Map();
  const ultimas = new Map();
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
      await crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente, interprete, ...(evaluador ? { evaluador } : {}), ...(respondedor ? { respondedor } : {}) })(
        { method: "POST", headers: { authorization: "Bearer token-bueno" }, body: { accion: "turno", texto: turno, ...(sesionId ? { sesionId } : {}) } },
        res,
      );
      estados.push({ caso: caso.id, codigo: res.codigo, codigoError: res.cuerpo?.codigo });
      ultimas.set(caso.id, res.cuerpo);
      return res.cuerpo;
    },
  });
  return { reporte, estados, bases, ultimas };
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

// =============================================================================
// 7.4-B2.3: el corpus con evaluadores de encaje dobles (sin IA).
// =============================================================================
// Evaluador doble «plausible»: sin criterio en «¿Qué abro…?» (c: ausente);
// con «fresco» prefiere Pinot Noir y Chardonnay; con «blanco», blancos.
function evaluadorPlausible() {
  return async (entrada) => {
    const p = norm(entrada.pedido);
    if (!/fresco|blanco|tinto/.test(p)) return { ok: true, valor: { v: 1, c: "ausente", e: "N".repeat(entrada.vinos.length), r: [] } };
    const letra = (f) => {
      const var_ = String(f[3] || "");
      if (/blanco/.test(p)) return /Chardonnay|Sauvignon|Torront/.test(var_) ? "A" : "B";
      if (/Pinot/.test(var_)) return "A";
      if (/Cabernet Franc|Chardonnay/.test(var_)) return "M";
      if (/ - /.test(var_)) return "N";
      return "B";
    };
    return { ok: true, valor: respuestaDe(entrada, letra) };
  };
}
const VARIANTES = Object.freeze({
  plausible: evaluadorPlausible(),
  todo_no_evaluable: evaluadorFijo((e) => ({ v: 1, c: "presente", e: "N".repeat(e.vinos.length), r: [] })).evaluador,
  invalido: evaluadorFijo((e) => ({ v: 1, c: "presente", e: "A".repeat(e.vinos.length + 1), r: [] })).evaluador,
  lanza: evaluadorQueLanza,
  personal: evaluadorFijo((e) => respuestaDe(e, () => "A", { razon: () => "Lo puntuaste alto y es tu favorito." })).evaluador,
});

for (const [nombre, evaluador] of Object.entries(VARIANTES)) {
  test(`B2.3 · corpus completo con el evaluador «${nombre}»: 0 violaciones, todo 200 y la aceptación de B2.1 se mantiene`, async () => {
    const { reporte, estados } = await correr({ evaluador });
    assert.deepEqual(reporte.casos.filter((c) => c.error).map((c) => `${c.id}: ${c.error}`), []);
    assert.deepEqual(reporte.casos.flatMap((c) => c.invariantes.map((x) => `${c.id} t${x.turno}: ${x.invariante} (${x.detalle})`)), []);
    assert.deepEqual(estados.filter((e) => e.codigo !== 200).map((e) => `${e.caso}: ${e.codigo}`), []);
    for (const id of ACEPTACION_B2_1) {
      const c = reporte.casos.find((x) => x.id === id);
      assert.deepEqual(c.esperado, [], `${id}: ${c.esperado.join("; ")}`);
    }
  });
}

// Con un intérprete doble que además reconoce pedidos con criterio (QT-01,
// CAV-02), el encaje decide la principal. Informativo: QT-01 completo y
// CAV-02 (tipo de vino) son de B3; la calidad real se mide en B2.5/B6.
const DOBLE_CRITERIO = { ...DOBLE, "tengo ganas de un tinto fresco": { intenciones: ["elegir"], puerta: "cellar" }, "prefiero un blanco": { intenciones: ["elegir"], puerta: "cellar" } };
async function interpreteConCriterio({ texto }) {
  const d = DOBLE_CRITERIO[norm(texto)];
  return d ? { ok: true, valor: { version: 1, requiereAclaracion: false, ...d } } : { ok: false, motivo: "sin_coincidencia" };
}

test("B2.3 · con criterio (dobles): QT-01 elige el Pinot Noir por encaje y CAV-02 un blanco con stock; 0 violaciones", async () => {
  const { reporte, ultimas } = await correr({ evaluador: VARIANTES.plausible, interprete: interpreteConCriterio });
  assert.deepEqual(reporte.casos.flatMap((c) => c.invariantes.map((x) => `${c.id}: ${x.invariante}`)), []);
  for (const id of ["QT-01", "CAV-02", ...ACEPTACION_B2_1]) {
    const c = reporte.casos.find((x) => x.id === id);
    assert.deepEqual(c.esperado, [], `${id}: ${c.esperado.join("; ")}`);
  }
  const principalDe = (id) => ultimas.get(id)?.recomendaciones?.find((r) => r.rol === "principal")?.wineId;
  assert.equal(principalDe("QT-01"), V.pinotPatagonia);
  assert.equal(principalDe("CAV-02"), V.chardonnay);
});

test("B2.3 · QT-12 con criterio y evaluador que intenta afirmar gustos: sin afirmaciones de gusto ni razones personales", async () => {
  const perfil = PERFILES.cava_sin_historial;
  const base = crearBase(escenarioDe(perfil));
  const res = resFalsa();
  await crearHandler({ entorno: ENTORNO, crearCliente: base.crearCliente, interprete: interpreteConCriterio, evaluador: VARIANTES.personal })(
    { method: "POST", headers: { authorization: "Bearer token-bueno" }, body: { accion: "turno", texto: "Tengo ganas de un tinto fresco" } }, res,
  );
  assert.equal(res.codigo, 200);
  assert.deepEqual(verificarInvariantes(res.cuerpo, { perfil }), []);
  assert.ok(!res.cuerpo.afirmaciones.some((a) => a.categoria === "verificado" && ["favorito", "puntuacion"].includes(a.tipo)));
  assert.ok(!res.cuerpo.afirmaciones.some((a) => a.categoria === "general"));
  // todas las razones obligatorias rechazadas → evaluación no utilizable → regla vigente con aviso
  assert.deepEqual(res.cuerpo.avisos.map((a) => a.codigo), ["evaluacion_no_disponible"]);
});

// =============================================================================
// 7.4-B2.4: preguntas enológicas con intérprete y respondedor dobles (sin IA).
// =============================================================================
const DOBLE_PREGUNTAS = {
  ...DOBLE_CRITERIO,
  "cuanto sale un buen cabernet franc": { intenciones: ["aprender"], puerta: null },
  "donde puedo comprar un pinot noir de patagonia": { intenciones: ["aprender"], puerta: null },
};
async function interpreteConPreguntas({ texto }) {
  const d = DOBLE_PREGUNTAS[norm(texto)];
  return d ? { ok: true, valor: { version: 1, requiereAclaracion: false, ...d } } : { ok: false, motivo: "sin_coincidencia" };
}
const ACEPTACION_B2_4 = Object.freeze(["QT-10", "QT-11", "DES-02", "DES-03", "VIEW-01", ...ACEPTACION_B2_1]);
const respondePlausible = () => respondedorDoble((e) => (/sale|comprar/.test(e.pregunta) ? { v: 1, a: "externo", t: "Suele ser un tinto fresco, con notas de hierbas." } : general(GUARDA))).respondedor;

test("B2.4 · QT-10, QT-11, DES-02, DES-03 y VIEW-01 cumplen lo esperado; 0 violaciones y todo 200", async () => {
  const { reporte, estados, ultimas } = await correr({ evaluador: VARIANTES.plausible, interprete: interpreteConPreguntas, respondedor: respondePlausible() });
  assert.deepEqual(reporte.casos.filter((c) => c.error).map((c) => `${c.id}: ${c.error}`), []);
  assert.deepEqual(reporte.casos.flatMap((c) => c.invariantes.map((x) => `${c.id}: ${x.invariante}`)), []);
  assert.deepEqual(estados.filter((e) => e.codigo !== 200), []);
  for (const id of ACEPTACION_B2_4) {
    const c = reporte.casos.find((x) => x.id === id);
    assert.deepEqual(c.esperado, [], `${id}: ${c.esperado.join("; ")}`);
  }
  assert.match(ultimas.get("QT-11").texto, /Todavía no cargaste vinos.*Si querés, puedo orientarte/);
  for (const id of ["DES-02", "DES-03"]) assert.match(ultimas.get(id).texto, /no cuento con información comercial actualizada/);
});

test("B2.4 · respondedor que falla o intenta afirmar datos personales: 0 violaciones, todo 200 y B2.1 se mantiene", async () => {
  for (const respondedor of [respondedorConFalla(null), respondedorConFalla("ia_tiempo_agotado"), respondedorDoble(general("Es tu favorito y sale $ 100.")).respondedor]) {
    const { reporte, estados, ultimas } = await correr({ interprete: interpreteConPreguntas, respondedor });
    assert.deepEqual(reporte.casos.flatMap((c) => c.invariantes.map((x) => `${c.id}: ${x.invariante}`)), []);
    assert.deepEqual(estados.filter((e) => e.codigo !== 200), []);
    assert.deepEqual([ultimas.get("QT-10").estado, ultimas.get("QT-10").afirmaciones], ["degradado", []]);
    for (const id of ACEPTACION_B2_1) assert.deepEqual(reporte.casos.find((x) => x.id === id).esperado, [], id);
  }
});
