// =============================================================================
// E2E de la publicación inicial de «¿Qué tomo?» sin IA: la compilación
// publicable (sin VITE_QT_ESCRITURA_LIBRE) muestra un aviso en lugar del campo
// de mensaje. Celular y escritorio, en Chrome, con el handler real sobre el
// doble en memoria. Lo lanza supabase/tests/run_que_tomo_e2e_local.sh. El campo
// de mensaje se prueba en que_tomo.e2e.mjs, con la variable en "true".
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { iniciarServidor } from "./servidor_memoria.mjs";
import { crearBase, USUARIO } from "../supabase_en_memoria.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const SHOTS = process.env.SHOTS_DIR || "/tmp/que-tomo-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const AVISO = "Próximamente podrás conversar sobre vinos";

const v = (n) => `c7426000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const PREF = {
  onboarding_status: "completed", wine_types_answer: "answered", preferred_wine_types: ["tinto"], exploration_open: true,
  preferred_grapes: ["cabernet_franc"], knowledge_level: "intermediate", onboarding_step: 4,
  onboarding_resolved_at: "2026-11-15T10:00:00Z", updated_at: "2026-11-15T10:00:00Z",
};
const VINOS = [
  { id: v(1), nombre: "Malbec Reserva de la Familia", bodega: "Bodega Norte", varietal: "Malbec", anada: 2020, stock: 2, favorito: true, puntuaciones: [4.5] },
  { id: v(2), nombre: "Gran Merlot", bodega: "Bodega Sur", varietal: "Merlot", anada: 2019, stock: 1, puntuaciones: [4] },
  { id: v(4), nombre: "Cabernet Franc Joven", bodega: "Finca Alta", varietal: "Cabernet Franc", anada: 2022, stock: 3 },
];
const CAVA = (stock) => ({ preferencias: PREF, vinos: VINOS.map((w) => ({ ...w, ...(stock === undefined ? {} : { stock }) })) });

const PERFILES = {
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  escritorio: { viewport: { width: 1280, height: 900 } },
};

let browser;
let srv;
let externasServidor = 0;
const fetchOriginal = globalThis.fetch;
before(async () => {
  srv = await iniciarServidor({ dist: process.env.APP_DIST, puerto: Number(process.env.E2E_PORT || 54397) });
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  // El handler corre en este proceso: cualquier llamada suya a la red se cuenta.
  globalThis.fetch = async () => { externasServidor += 1; throw new Error("no debería llamarse"); };
});
after(async () => { globalThis.fetch = fetchOriginal; await browser?.close(); await srv?.cerrar(); });

function sesion() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USUARIO, role: "authenticated", aud: "authenticated", exp })}.firma-de-prueba`;
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user: { id: USUARIO, aud: "authenticated", role: "authenticated", email: "kevin@test.local", app_metadata: {}, user_metadata: {} } };
}

async function abrirApp(escenario, perfil) {
  const base = crearBase(escenario);
  srv.usar(base);
  const context = await browser.newContext({ ...perfil, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await context.addInitScript((s) => window.localStorage.setItem("sb-127-auth-token", s), JSON.stringify(sesion()));
  const page = await context.newPage();
  const errores = [];
  const externas = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  // El servidor de pruebas no implementa Realtime: ese WebSocket falla siempre.
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|\/realtime\/v1\/websocket/.test(m.text())) errores.push(m.text()); });
  page.on("request", (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(srv.url)) externas.push(r.url()); });
  await page.goto(srv.url);
  await page.getByRole("button", { name: "Agregar vino" }).first().waitFor({ timeout: 15000 });
  const cerrar = async () => {
    assert.deepEqual(errores, [], "sin errores en la página");
    // Las tipografías de la app (Google Fonts), si las hubiera, no son IA.
    assert.deepEqual(externas.filter((u) => !/fonts\.(googleapis|gstatic)\.com/.test(u)), [], "sin llamadas externas del navegador");
    assert.equal(externasServidor, 0, "sin llamadas externas del servidor");
    assert.ok(base.tablas.recommendation_turns.every((t) => !t.ai_calls), "sin uso de IA");
    await context.close();
  };
  return { base, page, cerrar };
}
const dialogo = (page) => page.getByRole("dialog", { name: "¿Qué tomo?" });
async function abrirQueTomo(page) {
  await page.getByRole("button", { name: "¿Qué tomo?" }).click();
  await dialogo(page).waitFor();
  await page.getByTestId("estado-cargando").waitFor({ state: "detached" });
}
const cerrarQueTomo = async (page) => {
  await dialogo(page).getByRole("button", { name: "Cerrar" }).click();
  await dialogo(page).waitFor({ state: "detached" });
};
async function recomendar(page) {
  await dialogo(page).getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
}
async function verificarAviso(page, caso) {
  const aviso = page.getByTestId("aviso-escritura");
  assert.equal(await aviso.count(), 1, `${caso}: un aviso`);
  assert.equal((await aviso.innerText()).trim(), AVISO, caso);
  assert.ok(await aviso.isVisible(), `${caso}: visible`);
  assert.equal(await dialogo(page).locator("textarea, input, form, [contenteditable]").count(), 0, `${caso}: sin campo`);
  assert.equal(await dialogo(page).getByRole("button", { name: "Enviar" }).count(), 0, `${caso}: sin envío`);
}
const envejecer = (base) => {
  const viejo = new Date(Date.now() - 2 * 60 * 60 * 1000 - 5 * 60 * 1000).toISOString();
  for (const t of base.tablas.recommendation_turns) t.created_at = viejo;
};
const foto = (page, nombre) => page.screenshot({ path: path.join(SHOTS, `aviso-${nombre}.png`) });
const medidas = (page) => page.evaluate(() => {
  const caja = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, arriba: r.top, abajo: r.bottom, derecha: r.right, alto: r.height }; };
  return { pie: caja(".qt-pie"), panel: caja(".qt-panel"), cabecera: caja(".qt-cabecera"), aviso: caja('[data-testid="aviso-escritura"]'), ancho: window.innerWidth, alto: window.innerHeight, desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

for (const [nombre, perfil] of Object.entries(PERFILES)) {
  test(`${nombre}: aviso en lugar del campo; recomendación, alternativas, ficha, regreso y nueva conversación`, async () => {
    const { base, page, cerrar } = await abrirApp(CAVA(), perfil);
    await abrirQueTomo(page);
    await page.getByTestId("bienvenida").waitFor();
    await verificarAviso(page, "entrada");
    await foto(page, `${nombre}-01-entrada`);
    const conBoton = await medidas(page);

    await recomendar(page);
    assert.equal(await page.getByTestId("rec-principal").count(), 1);
    assert.equal(await page.getByTestId("rec-alternativa").count(), 2);
    await verificarAviso(page, "con recomendación");
    assert.equal(await page.locator(".qt-sugerencia").count(), 0);
    await page.waitForTimeout(600); // fin del desplazamiento suave
    await foto(page, `${nombre}-02-recomendacion`);
    const sinBoton = await medidas(page);
    assert.ok(conBoton.pie.alto <= 100 && sinBoton.pie.alto <= 60, `pie sin espacio sobrante (${conBoton.pie.alto} / ${sinBoton.pie.alto})`);

    const antes = await dialogo(page).innerText();
    await page.getByTestId("rec-alternativa").first().click();
    await page.getByRole("button", { name: "Editar vino" }).waitFor();
    await page.locator('button[aria-label="Cerrar"]').first().click();
    await page.getByRole("button", { name: "Editar vino" }).waitFor({ state: "detached" });
    assert.equal(await dialogo(page).innerText(), antes, "la conversación quedó intacta");
    assert.deepEqual([...new Set(base.tablas.recommendation_events.map((e) => e.event_type))].sort(), ["selected", "shown"], "misma medición");

    await page.getByTestId("nueva-conversacion").click();
    await page.getByTestId("bienvenida").waitFor();
    await verificarAviso(page, "conversación nueva");
    await recomendar(page);
    assert.equal(base.tablas.recommendation_sessions.length, 2);
    assert.ok(base.tablas.recommendation_sessions.every((s) => s.mode === "cellar"), "la interfaz no crea sesiones «open»");
    await cerrar();
  });

  test(`${nombre}: historial, recuperación y conversación vencida`, async () => {
    const { base, page, cerrar } = await abrirApp(CAVA(), perfil);
    await abrirQueTomo(page);
    await recomendar(page);
    await cerrarQueTomo(page);
    await abrirQueTomo(page);
    await page.getByTestId("rec-principal").waitFor();
    await verificarAviso(page, "recuperada");
    await page.getByTestId("abrir-historial").click();
    await page.getByTestId("historial-item").first().waitFor();
    assert.equal(await page.getByTestId("aviso-escritura").count(), 0, "el historial no lleva aviso");
    await page.getByTestId("historial-item").first().click();
    await verificarAviso(page, "desde el historial");
    await cerrarQueTomo(page);

    envejecer(base);
    await abrirQueTomo(page);
    await page.getByTestId("aviso-anterior-vencida").getByRole("button", { name: "Ver historial" }).click();
    await page.getByTestId("historial-item").first().click();
    await page.getByTestId("conversacion-vencida").waitFor();
    assert.equal(await page.getByTestId("rec-principal").count(), 1, "se puede consultar");
    assert.equal(await page.getByTestId("aviso-escritura").count(), 0, "vencida: solo el cierre y el botón");
    assert.equal(await dialogo(page).locator("textarea, form").count(), 0);
    await foto(page, `${nombre}-03-vencida`);
    await page.getByRole("button", { name: "Empezar una conversación nueva" }).click();
    await page.getByTestId("bienvenida").waitFor();
    await verificarAviso(page, "después de la vencida");
    await cerrar();
  });

  test(`${nombre}: sin stock y cava vacía: respuesta clara, aviso y sin tarjetas`, async () => {
    for (const [escenario, texto] of [[CAVA(0), "figuran sin stock"], [{ preferencias: PREF, vinos: [] }, "Todavía no cargaste vinos en Mi Cava"]]) {
      const { page, cerrar } = await abrirApp(escenario, perfil);
      await abrirQueTomo(page);
      await dialogo(page).getByRole("button", { name: "Elegir de mi cava" }).click();
      await page.getByText(texto, { exact: false }).waitFor();
      assert.equal(await page.getByTestId("rec-principal").count(), 0);
      await verificarAviso(page, texto);
      assert.equal(await page.locator(".qt-sugerencia").count(), 1, "la opción sigue disponible");
      if (escenario.vinos.length) await foto(page, `${nombre}-04-sin-stock`);
      await cerrar();
    }
  });
}

test("celular: el pie queda adherido abajo, sin desborde y sin tapar la última recomendación, también angosto y acostado", async () => {
  const { page, cerrar } = await abrirApp(CAVA(), PERFILES.celular);
  await abrirQueTomo(page);
  await recomendar(page);
  for (const [ancho, alto] of [[390, 844], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    for (const donde of ["arriba", "final"]) {
      if (donde === "final") { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(150); }
      const m = await medidas(page);
      const caso = `${ancho}x${alto} ${donde}`;
      assert.equal(Math.round(m.cabecera.arriba), 0, `${caso}: encabezado arriba`);
      assert.equal(Math.round(m.pie.abajo), alto, `${caso}: pie abajo`);
      assert.ok(m.desborde <= 0 && m.aviso.x >= 0 && m.aviso.derecha <= ancho, `${caso}: sin desborde`);
    }
    const ultima = await page.getByTestId("rec-alternativa").last().boundingBox();
    const m = await medidas(page);
    assert.ok(ultima.y + ultima.height <= m.pie.arriba, `${ancho}x${alto}: la última tarjeta no queda tapada`);
  }
  await cerrar();
});

test("escritorio: al abrir y al volver del historial, el teclado queda dentro de la ventana y llega a la opción y a las tarjetas", async () => {
  const { page, cerrar } = await abrirApp(CAVA(), PERFILES.escritorio);
  const enfocado = () => page.evaluate(() => {
    const a = document.activeElement;
    return { dentro: Boolean(a.closest(".qt-panel")), texto: a.getAttribute("aria-label") || a.textContent.trim().slice(0, 40), panel: a.classList.contains("qt-panel") };
  });
  const tabHasta = async (texto) => {
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const e = await enfocado();
      assert.ok(e.dentro, `Tab ${i + 1} sigue en la ventana (${e.texto})`);
      if (e.texto.includes(texto)) return;
    }
    assert.fail(`no se llegó a «${texto}»`);
  };
  await page.getByRole("button", { name: "¿Qué tomo?" }).focus();
  await page.keyboard.press("Enter");
  await page.getByTestId("bienvenida").waitFor();
  assert.deepEqual([(await enfocado()).panel, await page.locator(".qt-panel").evaluate((el) => getComputedStyle(el).outlineStyle)], [true, "none"]);
  await tabHasta("Elegir de mi cava");
  assert.equal(await page.locator(".qt-sugerencia").evaluate((el) => getComputedStyle(el).outlineStyle), "solid", "foco visible");
  await page.keyboard.press("Enter");
  await page.getByTestId("rec-principal").waitFor();
  await page.getByTestId("abrir-historial").click();
  await page.getByTestId("historial-item").first().waitFor();
  await page.getByRole("button", { name: "Volver a la conversación" }).click();
  await page.getByTestId("rec-principal").waitFor();
  assert.equal((await enfocado()).panel, true, "al volver del historial");
  await tabHasta("Ver la ficha de Malbec Reserva");
  await cerrar();
});

test("falla y reintento con el botón: no duplica ni ofrece editar", async () => {
  const { base, page, cerrar } = await abrirApp(CAVA(), PERFILES.celular);
  await abrirQueTomo(page);
  srv.control.respuestasForzadas.push({ status: 503, cuerpo: { error: "No se pudo guardar la conversación. Probá de nuevo.", codigo: "persistencia_error" } });
  await dialogo(page).getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("envio-fallido").waitFor();
  assert.equal(await page.getByRole("button", { name: "Editar", exact: true }).count(), 0);
  await page.getByRole("button", { name: "Reintentar" }).click();
  await page.getByTestId("rec-principal").waitFor();
  assert.equal(base.tablas.recommendation_turns.filter((t) => t.role === "user").length, 1);
  await cerrar();
});

test("una conversación con texto guardado antes se sigue leyendo completa", async () => {
  const { base, page, cerrar } = await abrirApp(CAVA(), PERFILES.celular);
  await page.evaluate(async (auth) => {
    await fetch("/api/que-tomo", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` }, body: JSON.stringify({ accion: "turno", texto: "¿Qué abro hoy?" }) });
  }, sesion().access_token);
  assert.equal(base.tablas.recommendation_turns.length, 2);
  await abrirQueTomo(page);
  await page.getByText("¿Qué abro hoy?").waitFor();
  await page.getByText("Todavía no puedo interpretar mensajes escritos.", { exact: false }).waitFor();
  await verificarAviso(page, "con texto previo");
  await cerrar();
});
