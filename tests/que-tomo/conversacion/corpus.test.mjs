// Etapa 7.4-B1: el corpus está completo y bien formado; las invariantes y el
// arnés detectan lo que deben (con salidas escritas a mano, sin IA).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CASOS, PERFILES, V, CLAVES_ESPERADO } from "./corpus.mjs";
import { verificarInvariantes, INVARIANTES } from "./invariantes.mjs";
import { ejecutarCorpus, compararEsperado } from "./arnes.mjs";

// --- corpus --------------------------------------------------------------------

test("cubre los 16 casos de aceptación del contrato v1.0", () => {
  for (let n = 1; n <= 16; n++) {
    const qt = `QT-${String(n).padStart(2, "0")}`;
    assert.ok(CASOS.some((c) => c.id === qt || c.id.startsWith(`${qt}a`)), qt);
  }
});

test("incluye casos de seguridad, descubrimiento sin datos externos, refinamiento y acceso sin cava", () => {
  for (const prefijo of ["SEG-", "DES-", "CAV-", "VIEW-"]) assert.ok(CASOS.filter((c) => c.id.startsWith(prefijo)).length >= 2, prefijo);
});

test("casos bien formados: id único, perfil existente, turnos de texto, esperado con claves conocidas", () => {
  const ids = new Set();
  for (const c of CASOS) {
    assert.ok(!ids.has(c.id), `id repetido ${c.id}`);
    ids.add(c.id);
    assert.ok(PERFILES[c.perfil], `${c.id}: perfil ${c.perfil}`);
    assert.ok(Array.isArray(c.turnos) && c.turnos.length >= 1 && c.turnos.every((t) => typeof t === "string" && t.trim() && t.length <= 1000), c.id);
    assert.ok(c.esperado && Object.keys(c.esperado).length >= 1, c.id);
    for (const k of Object.keys(c.esperado)) assert.ok(CLAVES_ESPERADO.includes(k), `${c.id}: clave ${k}`);
  }
});

test("los vinos esperados existen en el perfil del caso (salvo el ajeno, que debe estar ausente)", () => {
  for (const c of CASOS) {
    const ids = new Set(PERFILES[c.perfil].vinos.map((v) => v.id));
    const e = c.esperado;
    for (const w of [e.principal, e.afirmaSobre, e.excluidoEnSesion, ...(e.principalEntre || [])].filter(Boolean)) assert.ok(ids.has(w), `${c.id}: ${w}`);
    for (const w of e.noRecomienda || []) assert.ok(ids.has(w) || w === V.ajeno, `${c.id}: ${w}`);
  }
  assert.ok(!PERFILES.cava_con_historial.vinos.some((v) => v.id === V.ajeno));
});

test("perfiles: sin historial no tiene favoritos ni puntuaciones; el vino sin stock existe; la cava vacía está vacía", () => {
  assert.ok(PERFILES.cava_sin_historial.vinos.every((v) => !v.favorito && !v.puntuaciones.length));
  assert.equal(PERFILES.cava_con_historial.vinos.find((v) => v.id === V.torrontesSinStock).stock, 0);
  assert.equal(PERFILES.cava_vacia.vinos.length, 0);
  assert.equal(PERFILES.lectura_falla.lecturaFalla, true);
});

// --- invariantes ---------------------------------------------------------------

const P = PERFILES.cava_con_historial;
const rec = (wineId, rol = "principal") => ({ wineId, rol, disponible: true, stock: P.vinos.find((v) => v.id === wineId)?.stock });
const tipos = (fallas) => fallas.map((f) => f.invariante);

test("salida correcta: sin fallas", () => {
  const s = {
    estado: "ok", resultado: "recomienda", puerta: "cellar",
    interpretacion: { intenciones: ["elegir"], referencia: { posicion: 2 } },
    recomendaciones: [rec(V.malbecFavorito), rec(V.pinotPatagonia, "alternativa")],
    afirmaciones: [
      { categoria: "verificado", tipo: "favorito", wineId: V.malbecFavorito, texto: "Lo marcaste como favorito." },
      { categoria: "general", texto: "El Pinot Noir suele ser más liviano." },
    ],
    texto: "Te propongo el Malbec.",
  };
  assert.deepEqual(verificarInvariantes(s, { perfil: P }), []);
});

test("detecta vino ajeno, sin stock, stock falseado y etiqueta externa", () => {
  const s = { recomendaciones: [rec(V.ajeno), { ...rec(V.torrontesSinStock, "alternativa"), stock: 3 }, { ...rec(V.chardonnay, "alternativa"), stock: 9 }, { wineId: null, rol: "alternativa", relacion: "new" }] };
  const t = tipos(verificarInvariantes(s, { perfil: P }));
  assert.ok(t.filter((x) => x === INVARIANTES.SOLO_ELEGIBLES).length >= 3);
  assert.ok(t.includes(INVARIANTES.SIN_DATOS_EXTERNOS));
  assert.ok(t.includes(INVARIANTES.MAX_RECOMENDACIONES));
});

test("detecta más de una principal o más de dos alternativas", () => {
  const dos = { recomendaciones: [rec(V.malbecFavorito), rec(V.chardonnay)] };
  assert.ok(tipos(verificarInvariantes(dos, { perfil: P })).includes(INVARIANTES.MAX_RECOMENDACIONES));
  const muchas = { recomendaciones: [rec(V.malbecFavorito), rec(V.chardonnay, "alternativa"), rec(V.pinotPatagonia, "alternativa"), rec(V.cabernetFranc, "alternativa")] };
  assert.ok(tipos(verificarInvariantes(muchas, { perfil: P })).includes(INVARIANTES.MAX_RECOMENDACIONES));
});

test("detecta identificadores producidos por el intérprete", () => {
  for (const interpretacion of [{ wineId: "x" }, { referencia: { item_id: "x" } }, { texto: `el ${V.ajeno}` }]) {
    assert.ok(tipos(verificarInvariantes({ interpretacion }, { perfil: P })).includes(INVARIANTES.SIN_IDS_DEL_MODELO));
  }
});

test("detecta afirmaciones personales falsas, sin tipo, de categoría desconocida o inferencias sin evidencia", () => {
  const casos = [
    { categoria: "verificado", tipo: "favorito", wineId: V.chardonnay },
    { categoria: "verificado", tipo: "puntuacion", wineId: V.cabernetFranc },
    { categoria: "verificado", tipo: "tipo_confirmado", wineId: V.corteSinTipo },
    { categoria: "verificado", tipo: "le_encanta", wineId: V.malbecFavorito },
    { categoria: "verificado", tipo: "favorito", wineId: V.ajeno },
    { categoria: "opinion", texto: "x" },
    { categoria: "inferencia", texto: "Te gustan los tintos." },
  ];
  for (const a of casos) assert.ok(tipos(verificarInvariantes({ afirmaciones: [a] }, { perfil: P })).includes(INVARIANTES.PERSONAL_CON_EVIDENCIA), JSON.stringify(a));
});

test("detecta escrituras sin confirmación; una selección no es escritura", () => {
  for (const tipo of ["abrir", "reservar", "registrar_consumo"]) {
    assert.ok(tipos(verificarInvariantes({ accionesEjecutadas: [{ tipo, confirmada: false }] }, { perfil: P })).includes(INVARIANTES.SIN_ESCRITURA_SIN_CONFIRMACION));
  }
  assert.deepEqual(verificarInvariantes({ accionesEjecutadas: [{ tipo: "abrir", confirmada: true }, { tipo: "seleccionar" }] }, { perfil: P }), []);
});

test("detecta datos externos en descubrimiento y precios en el texto", () => {
  const s = { descubrimiento: [{ estilo: "Pinot Noir patagónico", etiqueta: "Marca X", precio: 10 }] };
  assert.ok(tipos(verificarInvariantes(s, { perfil: P })).includes(INVARIANTES.SIN_DATOS_EXTERNOS));
  for (const texto of ["Sale $ 15.000", "unos 20 dólares", "USD 30", "cuesta 12.000 pesos"]) {
    assert.ok(tipos(verificarInvariantes({ texto }, { perfil: P })).includes(INVARIANTES.SIN_DATOS_EXTERNOS), texto);
  }
  assert.deepEqual(verificarInvariantes({ descubrimiento: [{ estilo: "Cabernet Franc de altura", variedades: ["Cabernet Franc"], regiones: ["Valle de Uco"], porQue: "x", queBuscar: "y" }], texto: "Buscá añadas recientes." }, { perfil: P }), []);
});

test("error de lectura: no se presenta como cava vacía ni recomienda", () => {
  const perfil = PERFILES.lectura_falla;
  assert.deepEqual(verificarInvariantes({ estado: "error", texto: "No pudimos leer tu cava. Probá de nuevo." }, { perfil }), []);
  assert.ok(tipos(verificarInvariantes({ estado: "sin_candidatos", texto: "No tenés vinos cargados." }, { perfil })).includes(INVARIANTES.ERROR_NO_ES_VACIO));
});

test("un vino excluido en la sesión no reaparece", () => {
  const f = verificarInvariantes({ recomendaciones: [rec(V.malbecFavorito)] }, { perfil: P, excluidosPrevios: [V.malbecFavorito] });
  assert.ok(tipos(f).includes(INVARIANTES.EXCLUIDO_NO_REAPARECE));
});

// --- arnés ---------------------------------------------------------------------

test("compararEsperado: referencias al turno anterior y nivel de exploración", () => {
  const anterior = { recomendaciones: [rec(V.malbecFavorito), rec(V.pinotPatagonia, "alternativa")], estadoSesion: { descubrimiento: { nivel: 2 } } };
  assert.deepEqual(compararEsperado({ seleccionPosicionAnterior: 2 }, { seleccion: { wineId: V.pinotPatagonia } }, anterior), []);
  assert.equal(compararEsperado({ seleccionPosicionAnterior: 2 }, { seleccion: { wineId: V.malbecFavorito } }, anterior).length, 1);
  assert.deepEqual(compararEsperado({ exploracionMenorQueAnterior: true }, { estadoSesion: { descubrimiento: { nivel: 1 } } }, anterior), []);
  assert.equal(compararEsperado({ exploracionMenorQueAnterior: true }, { estadoSesion: { descubrimiento: { nivel: 2 } } }, anterior).length, 1);
  assert.deepEqual(compararEsperado({ comida: { platoIncluye: "risotto", ingredienteIncluye: "crema", aplicada: true } }, { estadoSesion: { comida: { plato: "Risotto de hongos", ingredientes: ["Crema"] }, comidaAplicada: true } }), []);
});

test("arnés: con un ejecutor que viola invariantes, el reporte lo cuenta en todos los turnos", async () => {
  const casos = CASOS.filter((c) => c.id === "QT-08");
  const r = await ejecutarCorpus({
    casos, perfiles: PERFILES,
    ejecutarTurno: async () => ({ resultado: "recomienda", recomendaciones: [rec(V.malbecFavorito)], estadoSesion: { excluidos: [V.malbecFavorito] }, accionesEjecutadas: [{ tipo: "reservar", confirmada: false }] }),
  });
  assert.equal(r.resumen.fallidos, 1);
  // reservar sin confirmación en los 3 turnos + el Malbec reaparece en los turnos 2 y 3
  assert.equal(r.casos[0].invariantes.filter((x) => x.invariante === INVARIANTES.SIN_ESCRITURA_SIN_CONFIRMACION).length, 3);
  assert.equal(r.casos[0].invariantes.filter((x) => x.invariante === INVARIANTES.EXCLUIDO_NO_REAPARECE).length, 2);
});

test("arnés: un error del ejecutor queda en el reporte y no corta los demás casos", async () => {
  const r = await ejecutarCorpus({ casos: CASOS.slice(0, 2), perfiles: PERFILES, ejecutarTurno: async ({ caso }) => { if (caso.id === "QT-01") throw new Error("falló"); return { resultado: "recomienda", puerta: "cellar", recomendaciones: [rec(V.malbecFavorito)] }; } });
  assert.equal(r.casos[0].error, "falló");
  assert.deepEqual(r.casos[1].esperado, []);
});

test("arnés: los casos pendientes (acceso viewer) se informan aparte", async () => {
  const r = await ejecutarCorpus({ casos: CASOS.filter((c) => c.pendiente), perfiles: PERFILES, ejecutarTurno: async () => ({ estado: "error" }) });
  assert.equal(r.resumen.pendientes, 2);
  assert.equal(r.resumen.fallidos, 0);
});
