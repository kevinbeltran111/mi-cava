// 7.4-B2.3: orden determinista con encaje en motorCellar (puro, sin base ni IA).
import { test } from "node:test";
import assert from "node:assert/strict";
import { prepararCellar, motorCellar, MOTIVOS_TENTATIVA, REGLA_ENCAJE, VERSION_MOTOR_CELLAR } from "../../api/_que-tomo/motor_cellar.js";
import { validarSalidaMotor } from "../../api/_que-tomo/motor.js";
import { NIVELES, ESTADOS_RAZON } from "../../api/_que-tomo/evaluacion.js";
import { contextoDe, v } from "./escenarios_cellar.mjs";

const R = "Fresco y de acidez marcada: encaja con lo pedido.";
const e = (nivel, estadoRazon, razon = null) => ({ nivel, estadoRazon, razon: estadoRazon === ESTADOS_RAZON.VALIDA ? (razon ?? R) : null });
const A = (r) => e(NIVELES.ALTO, ESTADOS_RAZON.VALIDA, r);
const M = (r) => e(NIVELES.MEDIO, ESTADOS_RAZON.VALIDA, r);
const AsinR = () => e(NIVELES.ALTO, ESTADOS_RAZON.SIN_RAZON_POR_DISENO);
const MsinR = () => e(NIVELES.MEDIO, ESTADOS_RAZON.SIN_RAZON_POR_DISENO);
const Minv = () => e(NIVELES.MEDIO, ESTADOS_RAZON.INVALIDA);
const B = () => e(NIVELES.BAJO, ESTADOS_RAZON.NO_REQUERIDA);
const Bvalida = () => e(NIVELES.BAJO, ESTADOS_RAZON.VALIDA);
const N = () => e(NIVELES.NO_EVALUABLE, ESTADOS_RAZON.NO_REQUERIDA);
const X = () => e(NIVELES.NO_EVALUADO, ESTADOS_RAZON.NO_REQUERIDA);

// 5 vinos: v1 favorito (máxima confianza) … v5 sin historial (mínima).
const VINOS = [
  { id: v(1), varietal: "Malbec", stock: 1, favorito: true, puntuaciones: [5] },
  { id: v(2), varietal: "Syrah", stock: 1, puntuaciones: [4.5] },
  { id: v(3), varietal: "Merlot", stock: 1, puntuaciones: [4] },
  { id: v(4), varietal: "Chardonnay", stock: 1, puntuaciones: [3] },
  { id: v(5), varietal: "Bonarda", stock: 1 },
];
function correr(porVino, { vinos = VINOS, preferencias } = {}) {
  const prep = prepararCellar(contextoDe({ vinos, ...(preferencias !== undefined ? { preferencias } : {}) }));
  assert.equal(prep.ok, true);
  const salida = motorCellar({ ...prep.entrada, consulta: null, encaje: { version: "enc-1", porVino, cobertura: { evaluados: 5, elegibles: 5 } } });
  return { prep, salida };
}
const ids = (s) => s.recomendaciones.map((r) => r.wineId);
const porVinoDe = (obj) => Object.fromEntries(Object.entries(obj).map(([n, f]) => [v(Number(n)), f()]));

test("encaje primero: un vino de baja confianza con encaje alto es la principal", () => {
  const { salida } = correr(porVinoDe({ 1: B, 2: M, 3: N, 4: B, 5: A }));
  assert.deepEqual(ids(salida), [v(5), v(2)]); // la B y la N no son alternativas
  assert.equal(salida.recomendaciones[0].signals.encaje.nivel, NIVELES.ALTO);
  assert.equal(salida.recomendaciones[0].signals.regla, REGLA_ENCAJE);
});

test("dentro de cada nivel decide la confianza personal (y su desempate determinista)", () => {
  const { salida } = correr(porVinoDe({ 1: M, 2: A, 3: A, 4: M, 5: A }));
  assert.deepEqual(ids(salida), [v(2), v(3), v(5)]);
  const { salida: s2 } = correr(porVinoDe({ 1: M, 2: N, 3: M, 4: M, 5: B }));
  assert.deepEqual(ids(s2), [v(1), v(3), v(4)]);
});

test("hasta dos alternativas, solo con encaje ≥ medio y razón válida", () => {
  const { salida } = correr(porVinoDe({ 1: A, 2: B, 3: N, 4: X, 5: B }));
  assert.deepEqual(ids(salida), [v(1)]);
  assert.equal(salida.recomendaciones[0].signals.encaje.tentativa, false);
});

test("alto/medio sin razón (por diseño o rechazada) conserva el nivel pero no se presenta", () => {
  const { salida } = correr(porVinoDe({ 1: AsinR, 2: Minv, 3: M, 4: MsinR, 5: M }));
  assert.deepEqual(ids(salida), [v(3), v(5)]);
});

test("exploración: solo si es presentable (≥ medio y razón válida)", () => {
  const vinos = [
    { id: v(1), varietal: "Malbec", stock: 1, favorito: true },
    { id: v(2), varietal: "Syrah", stock: 1, puntuaciones: [4.5] },
    { id: v(3), varietal: "Merlot", stock: 1, puntuaciones: [4] },
    { id: v(4), varietal: "Pinot Noir", stock: 1 }, // declarada, sin experiencias → exploración
  ];
  const conExp = correr({ [v(1)]: A(), [v(2)]: M(), [v(3)]: M(), [v(4)]: M() }, { vinos });
  assert.deepEqual(ids(conExp.salida), [v(1), v(2), v(4)]);
  assert.equal(conExp.salida.recomendaciones[2].signals.exploracion, true);
  for (const f of [B, N, MsinR, Minv]) {
    const { salida } = correr({ [v(1)]: A(), [v(2)]: M(), [v(3)]: M(), [v(4)]: f() }, { vinos });
    assert.deepEqual(ids(salida), [v(1), v(2), v(3)], f.name);
    assert.ok(salida.recomendaciones.every((r) => !r.signals.exploracion), f.name);
  }
});

test("tentativa por información insuficiente: una sola, sin alternativas, no evaluable antes que bajo", () => {
  const { salida } = correr(porVinoDe({ 1: B, 2: B, 3: N, 4: N, 5: B }));
  assert.deepEqual(ids(salida), [v(3)]);
  assert.deepEqual(salida.recomendaciones[0].signals.encaje, {
    nivel: NIVELES.NO_EVALUABLE, estadoRazon: ESTADOS_RAZON.NO_REQUERIDA, tentativa: true, motivoTentativa: MOTIVOS_TENTATIVA.INFORMACION_INSUFICIENTE,
  });
  assert.deepEqual(salida.recomendaciones[0].grounding.razones, []);
});

test("todos no evaluables: tentativa por información insuficiente, la de mayor confianza", () => {
  const { salida } = correr(porVinoDe({ 1: N, 2: N, 3: N, 4: N, 5: N }));
  assert.deepEqual(ids(salida), [v(1)]);
  assert.equal(salida.recomendaciones[0].signals.encaje.motivoTentativa, MOTIVOS_TENTATIVA.INFORMACION_INSUFICIENTE);
});

test("tentativa con un vino no evaluado: la falta de evaluación nunca cuenta como mal encaje", () => {
  const { salida } = correr(porVinoDe({ 1: B, 2: B, 3: B, 4: X, 5: X }));
  // entre los no evaluados decide la confianza: v5 (sin puntuar) > v4 (puntuación baja)
  assert.deepEqual(ids(salida), [v(5)]);
  assert.equal(salida.recomendaciones[0].signals.encaje.motivoTentativa, MOTIVOS_TENTATIVA.NO_EVALUADO);
});

test("tentativa por encaje bajo: solo si todos son B; lleva su razón obligatoria", () => {
  const { salida } = correr(porVinoDe({ 1: B, 2: Bvalida, 3: B, 4: B, 5: B }));
  // la B con razón es la primera por confianza entre las B en la evaluación
  // real; acá se verifica que la tentativa B toma el primer vino del orden
  // y que una B sin razón válida no se presenta (defensa).
  assert.equal(salida.ok, false);
  const { salida: s2 } = correr(porVinoDe({ 1: Bvalida, 2: B, 3: B, 4: B, 5: B }));
  assert.deepEqual(ids(s2), [v(1)]);
  assert.equal(s2.recomendaciones[0].signals.encaje.motivoTentativa, MOTIVOS_TENTATIVA.ENCAJE_BAJO);
  assert.deepEqual(s2.recomendaciones[0].grounding.razones, [{ categoria: "general", texto: R }]);
});

test("razones en grounding con categoría general; afirmaciones verificadas y explicación sin cambios (P4)", () => {
  const sin = motorCellar({ ...prepararCellar(contextoDe({ vinos: VINOS })).entrada, consulta: null });
  const { salida } = correr(porVinoDe({ 1: A, 2: M, 3: M, 4: B, 5: B }));
  for (const r of salida.recomendaciones) {
    const ref = sin.recomendaciones.find((x) => x.wineId === r.wineId);
    assert.deepEqual(r.grounding.afirmaciones, ref.grounding.afirmaciones);
    assert.equal(r.explicacion, ref.explicacion);
    assert.equal(r.grounding.version, VERSION_MOTOR_CELLAR);
    assert.deepEqual(r.grounding.razones, [{ categoria: "general", texto: R }]);
  }
});

test("determinismo: misma entrada → mismo orden; el orden de entrada de los candidatos no importa", () => {
  const pv = porVinoDe({ 1: M, 2: A, 3: M, 4: A, 5: N });
  const prep = prepararCellar(contextoDe({ vinos: VINOS }));
  const base = motorCellar({ ...prep.entrada, consulta: null, encaje: { porVino: pv } });
  const invertida = motorCellar({ ...prep.entrada, candidatos: [...prep.entrada.candidatos].reverse(), consulta: null, encaje: { porVino: pv } });
  assert.deepEqual(ids(invertida), ids(base));
  assert.deepEqual(ids(motorCellar({ ...prep.entrada, consulta: null, encaje: { porVino: pv } })), ids(base));
});

test("la salida con encaje pasa validarSalidaMotor contra los elegibles", () => {
  const { prep, salida } = correr(porVinoDe({ 1: A, 2: M, 3: B, 4: N, 5: M }));
  const val = validarSalidaMotor(salida, prep.entrada.candidatos);
  assert.equal(val.ok, true);
});

test("sin encaje: resultado idéntico a la regla vigente (regresión)", () => {
  const prep = prepararCellar(contextoDe({ vinos: VINOS }));
  const a = motorCellar({ ...prep.entrada, consulta: null });
  const b = motorCellar({ ...prep.entrada, consulta: null, encaje: undefined });
  assert.deepEqual(a, b);
  assert.ok(a.recomendaciones.every((r) => r.signals.regla === VERSION_MOTOR_CELLAR && r.signals.encaje === undefined && r.grounding.razones === undefined));
});
