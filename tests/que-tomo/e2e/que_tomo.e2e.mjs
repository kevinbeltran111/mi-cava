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
import { respondedorDoble, respondedorConFalla, general, GUARDA } from "../preguntas_dobles.mjs";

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

async function abrirApp(escenario, perfil = CELULAR, { base: baseExistente, deps } = {}) {
  const base = baseExistente || crearBase(escenario);
  srv.usar(base, deps);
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
    // Cierre B2.2: «¿Qué tomo?» conserva rol y título, pero sin aria-modal,
    // para que VoiceOver no restrinja la navegación y llegue a la ficha abierta
    // desde la conversación (la ficha se dibuja fuera de la ventana).
    assert.equal(await page.getByRole("dialog", { name: "¿Qué tomo?" }).getAttribute("aria-modal"), null, "sin aria-modal");
    assert.equal(await page.locator("[aria-modal]").count(), 0, "ninguna ventana modal declarada encima de la ficha");
    await page.getByRole("button", { name: "Editar vino" }).waitFor({ state: "visible" });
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
  const c = document.querySelector(".qt-cabecera").getBoundingClientRect();
  const pie = document.querySelector(".qt-pie").getBoundingClientRect();
  return { scrollY: Math.round(window.scrollY), cabecera: Math.round(c.top), pieAbajo: Math.round(pie.bottom), alto: window.innerHeight,
    cava: [...document.querySelectorAll("[data-cava]")].map((el) => getComputedStyle(el).display).join(",") };
});
const centro = async (loc) => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

// 7.4-B2.2, alternativa A (validada en iPhone con un prototipo aislado, ya retirado):
// la conversación es la página; encabezado y campo adheridos (sticky); nada
// se cancela ni se recoloca por JavaScript.
test("celular: estructura de la alternativa A (igual que el prototipo validado)", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  const estilos = await page.evaluate(() => {
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    return {
      cabecera: cs(".qt-cabecera").position, pie: cs(".qt-pie").position, lista: cs(".qt-mensajes").overflowY,
      fondo: cs(".qt-fondo").position, alturaVar: cs(".qt-fondo").getPropertyValue("--qt-alto"), transform: cs(".qt-panel").transform,
      body: document.body.style.position + "|" + document.body.style.overflow,
    };
  });
  assert.deepEqual(estilos, { cabecera: "sticky", pie: "sticky", lista: "visible", fondo: "relative", alturaVar: "", transform: "none", body: "|" });
  await context.close();
});

test("celular, gestos: nada se cancela; encabezado y campo siguen adheridos y la cava nunca aparece", async () => {
  const { page, context } = await abrirApp(muchosVinos());
  // Control: el simulador táctil desplaza la cava.
  await page.getByText("Vino de relleno 8").first().waitFor();
  await arrastrar(page, 195, 600, -400);
  assert.ok((await page.evaluate(() => window.scrollY)) > 100, "control: el gesto desplaza la cava");
  await page.evaluate(() => window.scrollTo(0, 0));
  await abrirQueTomo(page);
  await page.getByTestId("bienvenida").waitFor();
  const zonas = [
    ["encabezado", page.locator(".qt-cabecera h2")],
    ["sugerencias", page.locator(".qt-sugerencia")],
    ["campo vacío", page.getByLabel("Tu mensaje")],
    ["espacio vacío", page.getByTestId("bienvenida")],
  ];
  for (const [nombre, loc] of zonas) {
    const [x, y] = await centro(loc);
    for (const dy of [-300, 300]) {
      const mov = await arrastrar(page, x, y, dy);
      assert.equal(mov.cancelados, 0, `${nombre}: ningún gesto se cancela (${JSON.stringify(mov)})`);
      const e = await estadoVista(page);
      assert.deepEqual([e.cabecera, e.pieAbajo, e.cava], [0, e.alto, "none,none"], `${nombre} (${dy})`);
    }
  }
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  await context.close();
});

test("celular, gestos: una conversación larga se desplaza con la página; encabezado y campo quedan adheridos", async () => {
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
  assert.ok(alFinal.scrollY > 300, `la página quedó al final (${alFinal.scrollY})`);
  assert.ok(await page.getByText("cuatro", { exact: true }).isVisible(), "el último mensaje se ve");
  const [x, y] = await centro(page.locator(".qt-mensajes .qt-columna").first());
  const mov = await arrastrar(page, x, Math.min(y, 500), 400);
  assert.equal(mov.cancelados, 0);
  const arriba = await estadoVista(page);
  assert.ok(arriba.scrollY < alFinal.scrollY - 150, `se desplazó la página (${alFinal.scrollY} → ${arriba.scrollY})`);
  assert.deepEqual([arriba.cabecera, arriba.pieAbajo], [0, arriba.alto], "encabezado arriba y campo abajo");
  // Campo con texto largo: se puede arrastrar y seleccionar.
  await page.getByLabel("Tu mensaje").fill(Array.from({ length: 12 }, (_, i) => `línea ${i + 1}`).join("\n"));
  const [cx, cy] = await centro(page.getByLabel("Tu mensaje"));
  assert.equal((await arrastrar(page, cx, cy, 80)).cancelados, 0);
  await page.getByLabel("Tu mensaje").fill("texto para seleccionar");
  await page.getByLabel("Tu mensaje").selectText();
  assert.equal(await page.evaluate(() => { const t = document.getElementById("qt-mensaje"); return t.value.slice(t.selectionStart, t.selectionEnd); }), "texto para seleccionar");
  await context.close();
});

test("celular: con el teclado simulado y al rotar, el encabezado y el campo siguen visibles; al cerrar vuelve a la normalidad", async () => {
  const { page, context } = await abrirApp(CAVA());
  await abrirQueTomo(page);
  await page.getByRole("button", { name: "Elegir de mi cava" }).click();
  await page.getByTestId("rec-principal").waitFor();
  const visible = () => page.evaluate(() => {
    const c = document.querySelector(".qt-cabecera").getBoundingClientRect();
    const campo = document.getElementById("qt-mensaje").getBoundingClientRect();
    return { cabecera: Math.round(c.top), campoArriba: Math.round(campo.top), campoAbajo: Math.round(campo.bottom), vv: Math.round(window.visualViewport.height) };
  });
  await page.getByLabel("Tu mensaje").focus();
  for (const [ancho, alto, caso] of [[390, 500, "teclado"], [390, 844, "sin teclado"], [844, 390, "acostado"], [844, 220, "acostado con teclado"], [390, 844, "de vuelta"]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.waitForTimeout(400);
    const v = await visible();
    assert.equal(v.cabecera, 0, `${caso}: encabezado arriba`);
    assert.ok(v.campoArriba >= 0 && v.campoAbajo <= v.vv, `${caso}: campo dentro de la zona visible (${JSON.stringify(v)})`);
    if (caso === "teclado") await foto(page, "celular-09-zona-visible-reducida");
  }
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

// --- 7.4-B2.4: preguntas enológicas con intérprete y respondedor dobles (sin IA) ------
const interpreteE2E = async ({ texto }) => {
  const elegir = /abro/i.test(texto);
  return { ok: true, valor: { version: 1, intenciones: [elegir ? "elegir" : "aprender"], puerta: elegir ? "cellar" : null, requiereAclaracion: false } };
};
const escribir = async (page, texto) => {
  await page.getByLabel("Tu mensaje").fill(texto);
  await page.getByLabel("Tu mensaje").press("Enter");
};

test("B2.4 · QT-10 y continuidad: responde sin tarjetas, conserva el contexto y se recupera del historial; la falla informa", async () => {
  const { respondedor, llamadas } = respondedorDoble((e) => general(e.conversacion.length ? "En blancos, lo que más ayuda es la acidez." : GUARDA));
  const deps = { interprete: interpreteE2E, respondedor };
  const { base, page, context, errores } = await abrirApp(CAVA(), CELULAR, { deps });
  await abrirQueTomo(page);
  await escribir(page, "¿Qué es un vino de guarda?");
  await page.getByText(GUARDA).waitFor();
  await foto(page, "b24-01-pregunta");
  await escribir(page, "¿Y en blancos?");
  await page.getByText("En blancos, lo que más ayuda es la acidez.").waitFor();
  assert.equal(llamadas[1].conversacion.length, 2);
  assert.equal(await page.getByTestId("rec-principal").count(), 0);
  assert.equal(base.tablas.recommendation_sessions.length, 1);
  deps.respondedor = respondedorConFalla("ia_tiempo_agotado");
  await escribir(page, "¿Y en espumosos?");
  await page.getByText("No pude responder tu pregunta en este momento. Probá de nuevo en un rato.").waitFor();
  await page.reload();
  await abrirQueTomo(page);
  await page.getByText(GUARDA).waitFor();
  assert.deepEqual(errores, []);
  await context.close();
});

test("B2.4 · QT-11: cava vacía con la capacidad habilitada invita a preguntar; sin ella, no", async () => {
  for (const [habilitado, veces] of [[true, 1], [false, 0]]) {
    const { respondedor } = respondedorDoble(general(GUARDA), { habilitado });
    const { page, context } = await abrirApp({ preferencias: PREF, vinos: [] }, CELULAR, { deps: { interprete: interpreteE2E, respondedor } });
    await abrirQueTomo(page);
    await escribir(page, "¿Qué abro hoy?");
    await page.getByText("Todavía no cargaste vinos en Mi Cava", { exact: false }).waitFor();
    assert.equal(await page.getByText("Si querés, puedo orientarte sobre qué estilos o variedades buscar.", { exact: false }).count(), veces);
    if (habilitado) await foto(page, "b24-02-cava-vacia");
    await context.close();
  }
});
