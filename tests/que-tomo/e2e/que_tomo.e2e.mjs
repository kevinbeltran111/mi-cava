// =============================================================================
// E2E 7.4-B2.2: «¿Qué tomo?» conversacional con la app REAL (build de Vite) en
// Chrome, celular y escritorio. Backend: servidor_memoria.mjs (handler real
// de /api/que-tomo + lecturas REST sobre el doble en memoria). Lo lanza
// supabase/tests/run_que_tomo_e2e_local.sh. No toca ninguna base real.
// =============================================================================
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { iniciarServidor } from "./servidor_memoria.mjs";
import { crearBase, USUARIO } from "../supabase_en_memoria.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");
const DIST = process.env.APP_DIST;
const PUERTO = Number(process.env.E2E_PORT || 54397);
const CHROME = process.env.CHROME_BIN || "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS_DIR || "/tmp/que-tomo-shots";
fs.mkdirSync(SHOTS, { recursive: true });

const v = (n) => `c7422200-0000-0000-0000-${String(n).padStart(12, "0")}`;
const PREF = {
  onboarding_status: "completed", wine_types_answer: "answered", preferred_wine_types: ["tinto"], exploration_open: true,
  preferred_grapes: ["cabernet_franc"], knowledge_level: "intermediate", onboarding_step: 4,
  onboarding_resolved_at: "2026-11-15T10:00:00Z", updated_at: "2026-11-15T10:00:00Z",
};
const VINOS = {
  malbec: { id: v(1), nombre: "Malbec Reserva de la Familia", bodega: "Bodega Norte", varietal: "Malbec", anada: 2020, stock: 2, favorito: true, puntuaciones: [4.5] },
  merlot: { id: v(2), nombre: "Gran Merlot", bodega: "Bodega Sur", varietal: "Merlot", anada: 2019, stock: 1, puntuaciones: [4] },
  franc: { id: v(4), nombre: "Cabernet Franc Joven", bodega: "Finca Alta", varietal: "Cabernet Franc", anada: 2022, stock: 3 },
  corte: { id: v(7), nombre: "Corte del Valle", bodega: "Bodega Oeste", varietal: "Malbec - Syrah", anada: 2021, stock: 1, puntuaciones: [5] },
};
const CAVA = (extra = {}) => ({ preferencias: PREF, vinos: Object.values(VINOS).map((w) => ({ ...w })), ...extra });

let browser;
let srv;
before(async () => {
  srv = await iniciarServidor({ dist: DIST, puerto: PUERTO });
  browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
});
after(async () => { await browser?.close(); await srv?.cerrar(); });

const ESCRITORIO = { viewport: { width: 1280, height: 900 } };
const CELULAR = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

function sesion() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USUARIO, role: "authenticated", aud: "authenticated", exp })}.firma-de-prueba`;
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user: { id: USUARIO, aud: "authenticated", role: "authenticated", email: "kevin@test.local", app_metadata: {}, user_metadata: {} } };
}

async function abrirApp(escenario, perfil = CELULAR, { base: baseExistente } = {}) {
  const base = baseExistente || crearBase(escenario);
  srv.usar(base);
  const context = await browser.newContext({ ...perfil, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires" });
  await context.addInitScript((s) => window.localStorage.setItem("sb-127-auth-token", s), JSON.stringify(sesion()));
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  await page.goto(srv.url);
  await page.getByRole("button", { name: "Agregar vino" }).first().waitFor({ timeout: 15000 });
  return { base, page, context, errores };
}

async function abrirQueTomo(page) {
  await page.getByRole("button", { name: "¿Qué tomo?" }).click();
  await page.getByRole("dialog", { name: "¿Qué tomo?" }).waitFor();
  await page.getByTestId("estado-cargando").waitFor({ state: "detached" });
}

const foto = (page, nombre) => page.screenshot({ path: path.join(SHOTS, `${nombre}.png`), fullPage: false });
async function esperar(cond, ms = 6000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { if (await cond()) return; await new Promise((r) => setTimeout(r, 50)); }
  assert.fail("tiempo agotado esperando la condición");
}
const turnosUsuario = (base) => base.tablas.recommendation_turns.filter((t) => t.role === "user");
const envejecer = (base, sid) => {
  const viejo = new Date(Date.now() - 2 * 60 * 60 * 1000 - 5 * 60 * 1000).toISOString();
  for (const t of base.tablas.recommendation_turns) if (!sid || t.session_id === sid) t.created_at = viejo;
};
const turnosApi = () => srv.control.llamadasApi.filter((b) => b.accion === "turno");

for (const [nombrePerfil, perfil] of [["celular", CELULAR], ["escritorio", ESCRITORIO]]) {
  test(`${nombrePerfil}: entrada directa, sugerencia disponible, recomendación con jerarquía y ficha con regreso sin perder el estado`, async () => {
    const { base, page, context, errores } = await abrirApp(CAVA(), perfil);
    assert.equal(await page.getByRole("button", { name: "Elegir de mi cava" }).count(), 0, "el acceso anterior no está en la navegación");
    await abrirQueTomo(page);
    await page.getByTestId("bienvenida").waitFor();
    await page.getByText("La conversación se cierra tras 2 horas sin actividad. Podés consultarla desde el historial.").waitFor();
    const sugerencias = await page.getByRole("dialog").locator(".qt-sugerencia").allInnerTexts();
    assert.deepEqual(sugerencias.map((s) => s.trim()), ["Elegir de mi cava"], "solo capacidades disponibles");
    assert.equal(turnosApi().length, 0, "no envía nada al abrir");
    await foto(page, `${nombrePerfil}-01-entrada`);

    await page.getByRole("button", { name: "Elegir de mi cava" }).click();
    await page.getByTestId("rec-principal").waitFor();
    await page.getByText("Te propongo esta botella de tu cava, y dos alternativas por si preferís otra.").waitFor();
    assert.equal(await page.getByTestId("rec-principal").count(), 1);
    assert.equal(await page.getByTestId("rec-alternativa").count(), 2);
    assert.match(await page.getByTestId("rec-principal").innerText(), /Malbec Reserva de la Familia[\s\S]*Lo marcaste como favorito/);
    assert.equal(await page.getByTestId("msg-usuario").first().innerText(), "Elegir de mi cava");
    await esperar(() => base.tablas.recommendation_events.filter((e) => e.event_type === "shown").length === 3);
    await foto(page, `${nombrePerfil}-02-recomendacion`);

    // Ficha encima y regreso.
    const antes = await page.getByRole("dialog", { name: "¿Qué tomo?" }).innerText();
    const alternativa = (await page.getByTestId("rec-alternativa").first().locator("p").first().innerText()).replace(/ · para explorar$/, "");
    await page.getByTestId("rec-alternativa").first().click();
    await page.getByRole("button", { name: "Editar vino" }).waitFor();
    await page.getByRole("heading", { level: 2, name: alternativa }).first().waitFor();
    await esperar(() => base.tablas.recommendation_events.some((e) => e.event_type === "selected"));
    await foto(page, `${nombrePerfil}-03-ficha-encima`);
    await page.locator('button[aria-label="Cerrar"]').first().click();
    await page.getByRole("button", { name: "Editar vino" }).waitFor({ state: "detached" });
    assert.equal(await page.getByRole("dialog", { name: "¿Qué tomo?" }).innerText(), antes, "la conversación quedó intacta");

    // Texto libre (sin IA): respuesta informativa honesta.
    await page.getByLabel("Tu mensaje").fill("¿Qué abro hoy?");
    await page.getByLabel("Tu mensaje").press("Enter");
    await page.getByText("Todavía no puedo interpretar mensajes escritos.", { exact: false }).waitFor();
    assert.equal(await page.getByLabel("Tu mensaje").inputValue(), "");
    assert.equal(base.tablas.recommendation_sessions.length, 1, "misma conversación");

    if (perfil === CELULAR) {
      const caja = await page.getByLabel("Tu mensaje").boundingBox();
      assert.ok(caja.y + caja.height <= 844, "el campo de escritura queda dentro de la pantalla");
      assert.equal(await page.getByLabel("Tu mensaje").evaluate((el) => getComputedStyle(el).fontSize), "16px", "sin zoom automático en iOS");
      const enviar = await page.getByRole("button", { name: "Enviar" }).boundingBox();
      assert.ok(enviar.width >= 44 && enviar.height >= 44, "objetivo táctil de 44 px");
    }
    assert.deepEqual(errores, []);
    await context.close();
  });
}

test("recuperación: al volver a entrar se retoma la última conversación vigente con sus tarjetas", async () => {
  const { base, page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  const textoVivo = await page.getByTestId("rec-principal").innerText();
  await page.getByRole("button", { name: "Cerrar" }).last().click();
  await page.getByRole("dialog", { name: "¿Qué tomo?" }).waitFor({ state: "detached" });
  await abrirQueTomo(page);
  await page.getByTestId("rec-principal").waitFor();
  assert.equal(await page.getByTestId("rec-principal").innerText(), textoVivo, "la tarjeta reconstruida es igual a la vista en vivo");
  assert.equal(await page.getByTestId("bienvenida").count(), 0);
  // Continuar la misma conversación.
  await page.getByLabel("Tu mensaje").fill("gracias");
  await page.getByRole("button", { name: "Enviar" }).click();
  await esperar(() => turnosUsuario(base).length === 2);
  assert.equal(base.tablas.recommendation_sessions.length, 1);
  await context.close();
});

test("nueva conversación e historial: lista por actividad, consulta y continúa la vigente", async () => {
  const { base, page, context } = await abrirApp(CAVA(), ESCRITORIO);
  await abrirQueTomo(page);
  await page.getByLabel("Tu mensaje").fill("Primera conversación");
  await page.getByLabel("Tu mensaje").press("Enter");
  await page.getByTestId("msg-asistente").waitFor();
  await page.getByTestId("nueva-conversacion").click();
  await page.getByTestId("bienvenida").waitFor();
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  assert.equal(base.tablas.recommendation_sessions.length, 2);

  await page.getByTestId("abrir-historial").click();
  await page.getByTestId("historial-item").first().waitFor();
  const items = await page.getByTestId("historial-item").allInnerTexts();
  assert.equal(items.length, 2);
  assert.match(items[0], /Elegir de mi cava[\s\S]*Hoy, \d\d:\d\d[\s\S]*Actual/);
  assert.match(items[1], /Primera conversación[\s\S]*Vigente/);
  await foto(page, "escritorio-04-historial");

  await page.getByTestId("historial-item").nth(1).click();
  await page.getByText("Primera conversación").first().waitFor();
  assert.equal(await page.getByTestId("rec-principal").count(), 0);
  await page.getByLabel("Tu mensaje").fill("sigo acá");
  await page.getByLabel("Tu mensaje").press("Enter");
  await esperar(() => turnosUsuario(base).filter((t) => t.content === "sigo acá").length === 1);
  const primera = base.tablas.recommendation_sessions.find((s) => base.tablas.recommendation_turns.some((t) => t.session_id === s.id && t.content === "Primera conversación"));
  assert.ok(base.tablas.recommendation_turns.some((t) => t.session_id === primera.id && t.content === "sigo acá"), "continuó la conversación elegida");
  await context.close();
});

test("vencimiento: la última venció → abre una nueva; la anterior se consulta en el historial sin poder continuarla", async () => {
  const { base, page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await page.getByRole("button", { name: "Cerrar" }).last().click();
  envejecer(base);

  await abrirQueTomo(page);
  await page.getByTestId("bienvenida").waitFor();
  await page.getByTestId("aviso-anterior-vencida").waitFor();
  await foto(page, "celular-05-anterior-vencida");
  await page.getByTestId("aviso-anterior-vencida").getByRole("button", { name: "Ver historial" }).click();
  await page.getByTestId("historial-item").first().waitFor();
  assert.match(await page.getByTestId("historial-item").first().innerText(), /Cerrada/);
  await page.getByTestId("historial-item").first().click();
  await page.getByTestId("rec-principal").waitFor();
  await page.getByTestId("conversacion-vencida").waitFor();
  assert.equal(await page.getByLabel("Tu mensaje").count(), 0, "no se puede continuar");
  await foto(page, "celular-06-vencida-solo-consulta");
  await page.getByRole("button", { name: "Empezar una conversación nueva" }).click();
  await page.getByTestId("bienvenida").waitFor();
  await page.getByLabel("Tu mensaje").waitFor();
  assert.equal(base.tablas.recommendation_sessions.length, 1, "la nueva no existe hasta el primer mensaje");
  await context.close();
});

test("vencimiento durante el envío: aviso contextual, se conserva lo escrito y pasa a la conversación nueva", async () => {
  const { base, page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  envejecer(base);
  await page.getByLabel("Tu mensaje").fill("¿Y para mañana?");
  await page.getByLabel("Tu mensaje").press("Enter");
  await page.getByTestId("conversacion-vencida").waitFor();
  assert.equal(turnosUsuario(base).length, 1, "el servidor no lo registró");
  await page.getByRole("button", { name: "Empezar una conversación nueva" }).click();
  assert.equal(await page.getByLabel("Tu mensaje").inputValue(), "¿Y para mañana?", "lo escrito no se pierde");
  await context.close();
});

test("reintento seguro: respuesta perdida → se comprueba y se muestra sin duplicar; falla sin guardar → «Reintentar» envía una sola vez", async () => {
  const { base, page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  srv.control.perderRespuestas = 1;
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByText("Comprobando si tu mensaje llegó…").waitFor();
  await page.getByTestId("rec-principal").waitFor({ timeout: 10000 });
  assert.equal(await page.getByTestId("envio-fallido").count(), 0);
  assert.equal(turnosUsuario(base).length, 1, "un solo mensaje guardado");
  assert.equal(turnosApi().length, 1, "no se reenvió");

  srv.control.respuestasForzadas.push({ status: 503, cuerpo: { error: "No se pudo guardar la conversación. Probá de nuevo.", codigo: "persistencia_error" } });
  await page.getByLabel("Tu mensaje").fill("¿Qué abro hoy?");
  await page.getByLabel("Tu mensaje").press("Enter");
  await page.getByTestId("envio-fallido").waitFor();
  assert.match(await page.getByTestId("envio-fallido").innerText(), /no se guardó/i);
  await foto(page, "celular-07-envio-fallido");
  await page.getByRole("button", { name: "Reintentar" }).dblclick();
  await esperar(() => turnosUsuario(base).filter((t) => t.content === "¿Qué abro hoy?").length === 1);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(turnosUsuario(base).filter((t) => t.content === "¿Qué abro hoy?").length, 1, "sin duplicados");
  assert.equal(await page.getByTestId("envio-fallido").count(), 0);
  await context.close();
});

test("concurrencia: otro mensaje confirmado antes → se actualiza la conversación y se conserva lo escrito", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  srv.control.respuestasForzadas.push({ status: 409, cuerpo: { error: "Otro mensaje se está procesando.", codigo: "turno_en_curso" } });
  await page.getByLabel("Tu mensaje").fill("¿Y otro?");
  await page.getByLabel("Tu mensaje").press("Enter");
  await page.getByTestId("aviso-en-curso").waitFor();
  assert.equal(await page.getByLabel("Tu mensaje").inputValue(), "¿Y otro?");
  assert.equal(await page.getByTestId("rec-principal").count(), 1, "se recargó la conversación guardada");
  await context.close();
});

test("cava vacía y doble toque: respuesta del servidor sin tarjetas y un solo pedido", async () => {
  const { base, page, context } = await abrirApp({ preferencias: PREF, vinos: [] });
  // Con la biblioteca vacía el acceso existe igual (admin/editor).
  await abrirQueTomo(page);
  srv.control.retrasoApiMs = 400;
  await page.getByRole("button", { name: "Elegir de mi cava" }).dblclick();
  await page.getByText("Todavía no cargaste vinos en Mi Cava", { exact: false }).waitFor();
  assert.equal(turnosApi().length, 1, "el doble toque no duplica");
  assert.equal(await page.getByTestId("rec-principal").count(), 0);
  assert.equal(base.tablas.recommendation_sessions.length, 1);
  await context.close();
});

test("viewer: sin acceso a «¿Qué tomo?»", async () => {
  const base = crearBase({ rol: "viewer", preferencias: PREF, vinos: [] });
  srv.usar(base);
  const context = await browser.newContext({ ...CELULAR, locale: "es-AR" });
  await context.addInitScript((s) => window.localStorage.setItem("sb-127-auth-token", s), JSON.stringify(sesion()));
  const page = await context.newPage();
  await page.goto(srv.url);
  await page.getByText("Todavía no tenés tu propia Cava").waitFor({ timeout: 15000 });
  assert.equal(await page.getByRole("button", { name: "¿Qué tomo?" }).count(), 0);
  await context.close();
});

test("lectura del historial con error: se avisa y se puede reintentar (no se presenta como vacío)", async () => {
  const base = crearBase(CAVA());
  const { page, context } = await abrirApp(null, CELULAR, { base });
  await page.route("**/rest/v1/recommendation_sessions*", (r) => r.fulfill({ status: 500, body: "{}" }));
  await abrirQueTomo(page);
  await page.getByTestId("aviso-lectura").waitFor();
  await page.unroute("**/rest/v1/recommendation_sessions*");
  await page.getByTestId("aviso-lectura").getByRole("button", { name: "Reintentar" }).click();
  await page.getByTestId("aviso-lectura").waitFor({ state: "detached" });
  await context.close();
});

// --- 7.4-B2.2, correcciones posteriores al Preview ------------------------------------

// Abre «¿Qué tomo?» sin que Playwright desplace la página hasta el botón (para
// medir que la cava conserva su posición).
async function abrirSinDesplazar(page) {
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("¿Qué tomo?")).click());
  await page.getByRole("dialog", { name: "¿Qué tomo?" }).waitFor();
  await page.getByTestId("estado-cargando").waitFor({ state: "detached" });
}
const sugerenciasVisibles = (page) => page.getByRole("dialog", { name: "¿Qué tomo?" }).locator(".qt-sugerencia").count();
const muchosVinos = () => {
  const extra = Array.from({ length: 8 }, (_, i) => ({ id: v(20 + i), nombre: `Vino de relleno ${i + 1}`, bodega: "Bodega Relleno", varietal: "Bonarda", anada: 2018, stock: 0 }));
  return CAVA({ vinos: [...Object.values(VINOS).map((w) => ({ ...w })), ...extra] });
};

test("sugerencia inicial: desaparece tras la primera recomendación, no vuelve al recuperar y reaparece en una conversación nueva", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  assert.equal(await sugerenciasVisibles(page), 1);
  // Empezar con texto no la consume (no hubo recomendación).
  await page.getByLabel("Tu mensaje").fill("hola");
  await page.getByLabel("Tu mensaje").press("Enter");
  await page.getByTestId("msg-asistente").waitFor();
  assert.equal(await sugerenciasVisibles(page), 1, "sigue disponible si no hubo recomendación");
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  assert.equal(await sugerenciasVisibles(page), 0, "desaparece tras recomendar");
  // Recuperada: tampoco aparece.
  await page.getByRole("button", { name: "Cerrar" }).last().click();
  await abrirQueTomo(page);
  await page.getByTestId("rec-principal").waitFor();
  assert.equal(await sugerenciasVisibles(page), 0, "no reaparece al recuperar");
  await foto(page, "celular-08-sin-sugerencia-tras-recomendar");
  // Conversación nueva: vuelve.
  await page.getByTestId("nueva-conversacion").click();
  await page.getByTestId("bienvenida").waitFor();
  assert.equal(await sugerenciasVisibles(page), 1, "vuelve en una conversación nueva");
  await context.close();
});

test("texto fijo al escribir: solo menciona lo disponible", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByLabel("Tu mensaje").fill("¿Qué abro hoy?");
  await page.getByLabel("Tu mensaje").press("Enter");
  const texto = await page.getByTestId("msg-asistente").last().innerText();
  assert.match(texto, /Todavía no puedo interpretar mensajes escritos\. Por ahora puedo elegir una botella de tu cava con la opción «Elegir de mi cava», al comienzo de cada conversación\./);
  assert.doesNotMatch(texto, /comida|sorprend/i);
  await context.close();
});

test("celular: vista de pantalla completa; la cava se oculta (sin desmontar) y vuelve con su búsqueda y posición, también tras abrir una ficha", async () => {
  const { page, context } = await abrirApp(muchosVinos());
  await page.getByText("Vino de relleno 8").first().waitFor();
  const busqueda = page.getByPlaceholder("Buscar por nombre, bodega, varietal, región, lugar o añada...");
  await busqueda.fill("relleno");
  await page.getByText("Vino de relleno 8").first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 600));
  const y = await page.evaluate(() => window.scrollY);
  assert.ok(y > 300, `la cava tiene desplazamiento (${y})`);
  await abrirSinDesplazar(page);
  const cava = () => page.evaluate(() => [...document.querySelectorAll("[data-cava]")].map((el) => getComputedStyle(el).display));
  assert.deepEqual(await cava(), ["none", "none"], "la cava está oculta");
  assert.equal(await page.locator("[data-cava]").count(), 2, "sigue montada");
  assert.deepEqual(await page.evaluate(() => [window.scrollY, document.body.style.position]), [0, ""], "sin bloqueo del body");
  assert.equal(await page.locator(".qt-fondo").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(246, 239, 228)");
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await page.getByTestId("rec-principal").click();
  await page.getByRole("button", { name: "Editar vino" }).waitFor();
  assert.ok(await page.getByRole("button", { name: "Editar vino" }).isVisible(), "la ficha se ve con la cava oculta");
  await page.locator('button[aria-label="Cerrar"]').first().click();
  await page.getByRole("button", { name: "Editar vino" }).waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("rec-principal").count(), 1, "la conversación sigue");
  assert.deepEqual(await cava(), ["none", "none"]);
  await page.getByRole("button", { name: "Cerrar" }).last().click();
  await page.getByRole("dialog", { name: "¿Qué tomo?" }).waitFor({ state: "detached" });
  assert.deepEqual(await cava(), ["block", "block"], "la cava vuelve");
  assert.equal(await page.evaluate(() => window.scrollY), y, "misma posición");
  assert.equal(await busqueda.inputValue(), "relleno", "se conserva la búsqueda");
  await context.close();
});

// Arrastre con el dedo: eventos táctiles reales de Chrome (touchStart, varios
// touchMove, touchEnd). Input.synthesizeScrollGesture NO sirve: no desplaza
// ni siquiera la cava (verificado), así que una prueba con él pasaría sin
// probar nada. Devuelve cuántos touchmove fueron cancelados por la vista.
async function arrastrar(page, x, y, dy) {
  await page.evaluate(() => {
    window.__qtMov = { total: 0, cancelados: 0 };
    if (!window.__qtRegistro) {
      window.__qtRegistro = true;
      document.addEventListener("touchmove", (e) => { window.__qtMov.total += 1; if (e.defaultPrevented) window.__qtMov.cancelados += 1; });
    }
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: Math.round(x), y: Math.round(y) }] });
  const pasos = 12;
  for (let i = 1; i <= pasos; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: Math.round(x), y: Math.round(y + (dy * i) / pasos) }] });
    await new Promise((r) => setTimeout(r, 16));
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(300);
  return page.evaluate(() => window.__qtMov);
}
const estadoVista = (page) => page.evaluate(() => {
  const p = document.querySelector(".qt-panel").getBoundingClientRect();
  const m = document.querySelector(".qt-mensajes");
  return { scrollY: window.scrollY, offsetTop: Math.round(window.visualViewport.offsetTop), panelTop: Math.round(p.top), panelAlto: Math.round(p.height), lista: Math.round(m.scrollTop) };
});
const centro = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

test("celular, gestos: arrastrar sobre el encabezado, las sugerencias, el campo o un espacio vacío no mueve nada", async () => {
  const { page, context } = await abrirApp(muchosVinos());
  // Control: el mismo gesto SÍ desplaza la cava (el simulador funciona).
  await page.getByText("Vino de relleno 8").first().waitFor();
  await arrastrar(page, 195, 600, -400);
  assert.ok((await page.evaluate(() => window.scrollY)) > 100, "control: el gesto desplaza la cava");
  await page.evaluate(() => window.scrollTo(0, 0));
  await abrirQueTomo(page);
  await page.getByTestId("bienvenida").waitFor();
  const inicial = await estadoVista(page);
  assert.deepEqual([inicial.scrollY, inicial.offsetTop, inicial.panelTop, inicial.panelAlto], [0, 0, 0, 844]);
  const zonas = [
    ["encabezado", page.locator(".qt-cabecera h2")],
    ["sugerencias", page.locator(".qt-sugerencia")],
    ["campo vacío", page.getByLabel("Tu mensaje")],
    ["espacio vacío de la lista", page.getByTestId("bienvenida")],
  ];
  for (const [nombre, loc] of zonas) {
    const [x, y] = await centro(loc);
    for (const dy of [-300, 300]) {
      const mov = await arrastrar(page, x, y, dy);
      if (nombre !== "espacio vacío de la lista") assert.ok(mov.total > 0 && mov.cancelados === mov.total, `${nombre}: el arrastre se cancela (${JSON.stringify(mov)})`);
      else assert.equal(mov.cancelados, 0, "la lista no se cancela: la contiene overscroll-behavior");
      const e = await estadoVista(page);
      assert.deepEqual([e.scrollY, e.offsetTop, e.panelTop, e.panelAlto], [0, 0, 0, 844], `${nombre} (${dy})`);
    }
  }
  // Tocar sigue funcionando después de los gestos.
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await context.close();
});

test("celular, gestos: una conversación larga se desplaza con el dedo y el encabezado y el campo no se mueven", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  for (const texto of ["uno", "dos", "tres", "cuatro"]) {
    await page.getByLabel("Tu mensaje").fill(texto);
    await page.getByLabel("Tu mensaje").press("Enter");
    await page.getByText(texto, { exact: true }).waitFor();
    await page.getByTestId("estado-enviando").waitFor({ state: "detached" });
  }
  await page.waitForTimeout(400);
  const alFinal = await estadoVista(page);
  assert.ok(alFinal.lista > 300, "la lista quedó al final");
  const cabecera = await page.locator(".qt-cabecera").boundingBox();
  const campo = await page.getByLabel("Tu mensaje").boundingBox();
  const [x, y] = await centro(page.locator(".qt-mensajes"));
  const mov = await arrastrar(page, x, y, 400); // dedo hacia abajo: sube la conversación
  assert.equal(mov.cancelados, 0, "el arrastre en la lista no se cancela");
  const arriba = await estadoVista(page);
  assert.ok(arriba.lista < alFinal.lista - 150, `la lista se desplazó (${alFinal.lista} → ${arriba.lista})`);
  assert.deepEqual([arriba.scrollY, arriba.offsetTop, arriba.panelTop], [0, 0, 0], "la página no se movió");
  assert.deepEqual(await page.locator(".qt-cabecera").boundingBox(), cabecera, "encabezado estable");
  assert.deepEqual(await page.getByLabel("Tu mensaje").boundingBox(), campo, "campo estable");
  // Un texto largo en el campo (más líneas que las visibles) sí se desplaza.
  await page.getByLabel("Tu mensaje").fill(Array.from({ length: 12 }, (_, i) => `línea ${i + 1}`).join("\n"));
  const [cx, cy] = await centro(page.getByLabel("Tu mensaje"));
  const movCampo = await arrastrar(page, cx, cy, 80);
  assert.equal(movCampo.cancelados, 0, "el campo con texto largo no se bloquea");
  // Escribir y seleccionar siguen funcionando.
  await page.getByLabel("Tu mensaje").fill("texto para seleccionar");
  await page.getByLabel("Tu mensaje").selectText();
  assert.equal(await page.evaluate(() => { const t = document.getElementById("qt-mensaje"); return t.value.slice(t.selectionStart, t.selectionEnd); }), "texto para seleccionar");
  await context.close();
});

test("celular: la ventana sigue a la zona visible al achicarse (teclado) y recupera la altura al volver", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await page.waitForTimeout(500);
  const medir = () => page.evaluate(() => {
    const p = document.querySelector(".qt-panel").getBoundingClientRect();
    const c = document.querySelector(".qt-cabecera").getBoundingClientRect();
    const campo = document.getElementById("qt-mensaje").getBoundingClientRect();
    const m = document.querySelector(".qt-mensajes");
    // La altura tiene que venir de --qt-alto en el contenedor (en Safari,
    // 100dvh NO se achica con el teclado; en Chrome sí, y escondería el error).
    const variable = parseInt(getComputedStyle(document.querySelector(".qt-fondo")).getPropertyValue("--qt-alto"), 10);
    return { alto: Math.round(p.height), top: Math.round(p.top), cabecera: Math.round(c.top), campoAbajo: Math.round(campo.bottom),
      alFinal: m.scrollHeight - m.scrollTop - m.clientHeight < 2, vv: Math.round(window.visualViewport.height), scrollY: window.scrollY, variable };
  });
  const antes = await medir();
  assert.deepEqual([antes.alto, antes.top, antes.cabecera], [844, 0, 0]);
  await page.getByLabel("Tu mensaje").focus();
  // Simula el teclado: la zona visible pasa a 500 px.
  await page.setViewportSize({ width: 390, height: 500 });
  await page.waitForTimeout(600);
  const conTeclado = await medir();
  assert.equal(conTeclado.alto, conTeclado.vv, "la ventana ocupa exactamente la zona visible");
  assert.equal(conTeclado.variable, conTeclado.vv, "la altura la fija --qt-alto del contenedor");
  assert.equal(conTeclado.cabecera, 0, "encabezado estable arriba");
  assert.ok(conTeclado.campoAbajo <= conTeclado.vv, "campo de escritura dentro de la zona visible");
  assert.equal(conTeclado.alFinal, true, "sigue viendo el último mensaje");
  assert.equal(conTeclado.scrollY, 0, "la página de fondo no se desplazó");
  await foto(page, "celular-09-zona-visible-reducida");
  await page.getByLabel("Tu mensaje").blur();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const despues = await medir();
  assert.deepEqual([despues.alto, despues.top, despues.cabecera, despues.variable], [844, 0, 0, 844], "recupera la altura completa");
  // Rotación.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(600);
  const girado = await medir();
  assert.deepEqual([girado.alto, girado.top, girado.cabecera], [girado.vv, 0, 0], "acostado: diseño de celular a pantalla completa");
  assert.ok(girado.campoAbajo <= girado.vv);
  // Acostado y con teclado.
  await page.getByLabel("Tu mensaje").focus();
  await page.setViewportSize({ width: 844, height: 220 });
  await page.waitForTimeout(600);
  const giradoTeclado = await medir();
  assert.equal(giradoTeclado.alto, giradoTeclado.vv);
  assert.ok(giradoTeclado.campoAbajo <= giradoTeclado.vv, "campo visible también acostado con teclado");
  await context.close();
});

test("escritorio sin regresión: fondo translúcido, sin fijar la página y la ventana no la desplaza al recibir mensajes", async () => {
  const { page, context } = await abrirApp(muchosVinos(), ESCRITORIO);
  await page.getByText("Vino de relleno 8").first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 300));
  const y = await page.evaluate(() => window.scrollY);
  assert.ok(y > 0);
  await abrirSinDesplazar(page);
  assert.equal(await page.locator(".qt-fondo").evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(43, 33, 28, 0.55)");
  assert.deepEqual(await page.evaluate(() => [document.body.style.position, document.body.style.overflow]), ["", "hidden"]);
  const panel = await page.locator(".qt-panel").boundingBox();
  assert.deepEqual([Math.round(panel.width), Math.round(panel.x)], [720, 280], "panel centrado de 720 px");
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.scrollY), y, "la página de fondo no se movió");
  await page.getByRole("button", { name: "Cerrar" }).last().click();
  assert.deepEqual(await page.evaluate(() => [window.scrollY, document.body.style.overflow]), [y, ""]);
  await context.close();
});
