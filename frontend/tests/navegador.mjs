import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { preview } from "vite";
import { crearApp } from "../../backend/src/app.js";
import { crearPool } from "../../backend/src/config/postgres.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "../../backend/tests/soporte.js";
import { verificarGantt } from "./gantt-navegador.mjs";
import { verificarSubtareas } from "./subtareas-navegador.mjs";
import { verificarAdjuntos } from "./adjuntos-navegador.mjs";
import { verificarDependencias } from "./dependencias-navegador.mjs";

const frontend = fileURLToPath(new URL("../", import.meta.url));
const canal = process.env.TASKFLOW_NAVEGADOR || "msedge";
assert.ok(["msedge", "chrome"].includes(canal), "Selecciona Edge o Chrome para la suite local.");
const evidencia = resolve(frontend, "../output/playwright/fase9", canal);
let pool = crearPool();
const viewport = { width: 1440, height: 960 };
const excepciones = [];
const consola = [];
const httpFallidos = new Map();
const respuestasEsperadas = new Set([401, 403, 404, 409]);
const escaneos = [];
const diagnostico = process.env.TASKFLOW_DIAGNOSTICO_ACCESIBILIDAD === "1";
let paradaIntencional = false;
let servidor, vite, browser, base;
const notas = [];
let capturas = 0;

function paso(nombre) {
  notas.push(nombre);
  console.log("✓ " + nombre);
}

function vigilar(page) {
  page.on("pageerror", (error) => excepciones.push(error.message));
  page.on("console", (registro) => {
    if (registro.type() === "error" && !registro.text().startsWith("Failed to load resource:")) consola.push(registro.text());
  });
  page.on("response", (respuesta) => {
    if (respuesta.status() >= 400) {
      const estado = respuesta.status();
      const caso = paradaIntencional && [500, 502].includes(estado) ? estado + "-indisponibilidad" : String(estado);
      httpFallidos.set(caso, (httpFallidos.get(caso) ?? 0) + 1);
    }
  });
  page.on("request", (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== new URL(base).origin) {
      consola.push("Solicitud fuera del origen local.");
    }
  });
}

async function accesibilidad(page, vista) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const fallos = violations.map(({ id, impact, nodes }) =>
    ({ regla: id, impacto: impact, elementos: nodes.map((n) => n.target) }));
  escaneos.push({ vista, fallos });
  console.log(JSON.stringify({ accesibilidad: vista, hallazgos: fallos }));
}

const boton = (p, nombre) => p.getByRole("button", { name: nombre, exact: true });
const link = (p, nombre) => p.getByRole("link", { name: nombre, exact: true });
const encabezado = (p, nombre) => p.getByRole("heading", { level: 1, name: nombre, exact: true });
const formulario = (p) => p.getByRole("dialog");
const visible = (locator) => locator.waitFor({ state: "visible" });
const oculto = (locator) => locator.waitFor({ state: "hidden" });
async function crearPagina() {
  const contexto = await browser.newContext({ viewport, locale: "es-HN", timezoneId: "America/Tegucigalpa" });
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(12000);
  vigilar(pagina);
  return pagina;
}
async function guardar(page, archivo) {
  const cierre = boton(page.locator("#avisos"), "Cerrar");
  if (await cierre.isVisible()) await cierre.click();
  await page.screenshot({ path: resolve(evidencia, archivo + ".png"), animations: "disabled",
    fullPage: ["03-inicio-escritorio", "06-tarea-historial", "10-dashboard-proyecto", "12-dashboard-movil", "17-gantt-movil",
      "18-subtareas-escritorio", "19-subtareas-movil", "20-adjuntos-escritorio", "21-adjuntos-movil"].includes(archivo) });
  capturas++;
}

async function sesion(alias, page = null, clave = claveDemo()) {
  const p = page ?? await crearPagina();
  if (!page) {
    await p.goto(base);
  }
  await p.getByLabel("Correo electrónico", { exact: true }).fill(correoDemo(alias));
  await p.getByLabel("Contraseña", { exact: true }).fill(clave);
  const respuesta = p.waitForResponse((r) => r.url().endsWith("/api/v1/auth/login") && r.request().method() === "POST");
  await boton(p, "Iniciar sesión").click();
  assert.equal((await respuesta).status(), 200, "El acceso válido llega a Express.");
  await oculto(encabezado(p, "Inicia sesión"));
  return p;
}

function aviso(p, texto) {
  return visible(p.locator("#avisos").getByText(texto, { exact: true }));
}

async function cerrarHttp(http) {
  http.closeAllConnections();
  await new Promise((resolver) => http.close(resolver));
}

async function moverConRaton(p, origen, destino) {
  await origen.scrollIntoViewIfNeeded();
  const inicio = await origen.boundingBox();
  const fin = await destino.boundingBox();
  assert.ok(inicio && fin, "Las columnas están visibles.");
  const x = inicio.x + inicio.width / 2;
  const y = inicio.y + inicio.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 7, y + 2, { steps: 3 });
  await p.mouse.move(fin.x + fin.width / 2, fin.y + 7, { steps: 18 });
  await p.mouse.move(fin.x + fin.width / 2, fin.y + 10, { steps: 2 });
  await p.mouse.up();
}

async function verificarAvance(page) {
  async function solicitar(ruta, method = "GET", datos, token, codigo = 200) {
    const respuesta = await fetch(new URL("api/v1" + ruta, base), {
      method,
      headers: { ...(token && { Authorization: "Bearer " + token }), ...(datos && { "Content-Type": "application/json" }) },
      ...(datos && { body: JSON.stringify(datos) }),
    });
    assert.equal(respuesta.status, codigo, method + " " + ruta);
    if (codigo === 204) return;
    return (await respuesta.json()).datos;
  }
  const { accessToken } = await solicitar("/auth/login", "POST",
    { correo: correoDemo("admin"), contrasena: claveDemo() });
  const { rows: [{ id: liderId }] } = await pool.query("SELECT id FROM public.usuarios WHERE correo=$1", [correoDemo("elena")]);
  const llamar = (ruta, method, datos, codigo) => solicitar(ruta, method, datos, accessToken, codigo);
  const nombre = "Proyecto de auditoría de avance";
  const { id } = await llamar("/proyectos", "POST", { nombre, descripcion: "Control de avance en QA", fechaInicio: "2020-01-01", liderId }, 201);
  const ruta = "/proyectos/" + id;
  const evidencias = [];
  const control = page.getByLabel("Avance del proyecto", { exact: true });
  await page.goto(base + "#" + ruta);
  await visible(encabezado(page, nombre));

  async function verificar(escenario, activas, finalizadas, porcentaje) {
    const ordenada = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1" + ruta + "/avance");
    await page.evaluate(() => window.dispatchEvent(new Event("taskflow:recargar")));
    const respuesta = await ordenada;
    assert.equal(respuesta.status(), 200);
    const { datos: api } = await respuesta.json();
    await visible(page.getByText(finalizadas + " de " + activas + " tareas", { exact: true }));
    assert.equal(Number(await control.getAttribute("value")), porcentaje, escenario + " en interfaz");
    const { rows: [sql] } = await pool.query(
      "SELECT count(*)::int AS activas, count(*) FILTER (WHERE estado_codigo='finalizado')::int AS finalizadas " +
      "FROM public.tareas WHERE proyecto_id=$1 AND archivada_en IS NULL AND eliminada_en IS NULL", [id],
    );
    assert.deepEqual([sql.activas, sql.finalizadas], [activas, finalizadas], escenario + " en tablas base");
    assert.deepEqual([api.activas, api.finalizadas, api.porcentaje], [activas, finalizadas, porcentaje], escenario + " en API");
    evidencias.push({ escenario, activas, finalizadas, porcentaje });
  }

  const crear = (titulo) => llamar(ruta + "/tareas", "POST", { titulo }, 201);
  const tarea = (idTarea) => ruta + "/tareas/" + idTarea;
  async function cambiar(idTarea, subruta, datos) {
    const { version } = await llamar(tarea(idTarea));
    return llamar(tarea(idTarea) + subruta, "PATCH", { ...datos, version });
  }

  await verificar("Sin tareas", 0, 0, 0);
  const primera = await crear("Diseñar material");
  const segunda = await crear("Validar contenido");
  await verificar("Todas pendientes", 2, 0, 0);
  await cambiar(primera.id, "/estado", { estado: "finalizado" });
  await verificar("Una finalizada", 2, 1, 50);
  await cambiar(segunda.id, "/estado", { estado: "finalizado" });
  await verificar("Todas finalizadas", 2, 2, 100);
  await crear("Revisión nueva");
  await verificar("Nueva tarea", 3, 2, 66.67);
  const reabierta = await cambiar(segunda.id, "/estado", { estado: "en_proceso" });
  assert.equal(reabierta.finalizadaEn, null);
  await verificar("Reapertura", 3, 1, 33.33);
  await cambiar(primera.id, "/archivo", { archivada: true });
  await verificar("Archivo de finalizada", 2, 0, 0);
  const restaurada = await cambiar(primera.id, "/archivo", { archivada: false });
  await verificar("Restauración", 3, 1, 33.33);
  await llamar(tarea(primera.id) + "?version=" + restaurada.version, "DELETE", undefined, 204);
  await verificar("Baja lógica de finalizada", 2, 0, 0);
  await writeFile(resolve(evidencia, "avance.json"), JSON.stringify(evidencias, null, 2) + "\n");
  paso("Avance automático en nueve escenarios, cotejado en interfaz, API y tablas PostgreSQL");
}

try {
  await confirmarAislamiento(pool);
  await mkdir(evidencia, { recursive: true });
  servidor = await new Promise((resolver) => {
    const http = createServer().listen(0, "127.0.0.1", () => resolver(http));
  });
  process.env.TASKFLOW_API_URL = "http://127.0.0.1:" + servidor.address().port;
  vite = await preview({ root: frontend, configFile: resolve(frontend, "vite.config.js"), preview: { port: 0 } });
  base = "http://127.0.0.1:" + vite.httpServer.address().port + "/";
  // Toda la regresión comparte una IP local e incluye reinicios y recorridos de los tres roles.
  const config = { ...configPruebas(), limiteGeneral: 1000 };
  config.origenes.push(new URL(base).origin);
  servidor.on("request", await crearApp({ pool, config }));
  browser = await chromium.launch({ channel: canal });
  const admin = await crearPagina();
  const documento = await admin.goto(base + "#/usuarios");
  const politica = documento.headers()["content-security-policy"] ?? "";
  console.log(JSON.stringify({ cabeceraCspDocumento: Boolean(politica) }));
  if (!diagnostico) {
    assert.match(politica, /script-src 'self'/);
    assert.match(politica, /frame-ancestors 'none'/);
  }
  await visible(encabezado(admin, "Inicia sesión"));
  await accesibilidad(admin, "inicio-sesion");
  await guardar(admin, "01-acceso");
  await admin.getByLabel("Correo electrónico").fill(correoDemo("admin"));
  await admin.getByLabel("Contraseña", { exact: true }).fill("credencial-invalida-de-prueba");
  await boton(admin, "Iniciar sesión").click();
  await visible(admin.getByRole("alert"));
  await sesion("admin", admin);
  await visible(encabezado(admin, "Usuarios"));
  await admin.getByLabel("Buscar", { exact: true }).fill("Rafael");
  await boton(admin, "Aplicar").click();
  await visible(admin.getByRole("cell", { name: /Rafael Demo/ }));
  assert.equal(await admin.getByRole("row").count(), 2);
  await boton(admin, "Limpiar").click();
  await visible(admin.getByRole("cell", { name: /Ana Demo/ }));
  const literal = "<b>Consulta de QA</b>";
  await admin.getByLabel("Buscar", { exact: true }).fill(literal);
  await boton(admin, "Aplicar").click();
  await visible(admin.getByText("Sin resultados", { exact: true }));
  assert.equal(await admin.getByLabel("Buscar", { exact: true }).inputValue(), literal);
  assert.equal(await admin.locator("#contenido b").count(), 0);
  await boton(admin, "Limpiar").click();
  await visible(admin.getByRole("cell", { name: /Ana Demo/ }));
  await guardar(admin, "02-usuarios");
  await boton(admin, "Crear usuario").click();
  await accesibilidad(admin, "modal-usuario");
  await formulario(admin).getByLabel("Nombre", { exact: true }).fill("Mara Automatización");
  await formulario(admin).getByLabel("Correo electrónico").fill(correoDemo("mara"));
  await formulario(admin).getByLabel("Contraseña inicial").fill(claveDemo());
  await boton(formulario(admin), "Crear usuario").click();
  await aviso(admin, "Usuario creado.");
  await boton(admin, "Siguiente").click();
  await visible(admin.getByText("Página 2 de 2", { exact: false }));
  await admin.getByLabel("Buscar", { exact: true }).fill("Mara");
  await boton(admin, "Aplicar").click();
  const mara = admin.getByRole("row", { name: /Mara Automatización/ });
  await boton(mara, "Editar").click();
  await formulario(admin).getByLabel("Nombre", { exact: true }).fill("Mara Revisión");
  await boton(formulario(admin), "Guardar cambios").click();
  await aviso(admin, "Usuario actualizado.");
  const editada = admin.getByRole("row", { name: /Mara Revisión/ });
  await boton(editada, "Cambiar rol").click();
  await formulario(admin).getByLabel("Rol", { exact: true }).selectOption("lider");
  await boton(formulario(admin), "Guardar cambios").click();
  await aviso(admin, "Rol actualizado.");
  await boton(editada, "Desactivar").click();
  await boton(formulario(admin), "Desactivar").click();
  await aviso(admin, "Usuario desactivado.");
  await boton(editada, "Activar").click();
  await boton(formulario(admin), "Activar").click();
  await aviso(admin, "Usuario activado.");
  paso("Acceso, credenciales incorrectas, usuarios, filtros, paginación, edición y roles");

  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Inicio").click();
  await visible(encabezado(admin, "Inicio"));
  await visible(admin.getByText("Proyectos en marcha", { exact: true }));
  await admin.waitForFunction(() => {
    const graficos = [...document.querySelectorAll(".lienzo-estadistico canvas")];
    return graficos.length === 3 && graficos.every((canvas) => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      return data.some((valor, indice) => indice % 4 === 3 && valor > 0);
    });
  });
  await guardar(admin, "03-inicio-escritorio");
  await accesibilidad(admin, "dashboard-oscuro");
  await admin.getByLabel("Proyecto", { exact: true }).selectOption({ label: "Portal estudiantil" });
  await visible(admin.getByText("Estadísticas de Portal estudiantil.", { exact: true }));
  await admin.getByLabel("Equipo", { exact: true }).selectOption({ label: "Experiencia" });
  await admin.getByLabel("Responsable", { exact: true }).selectOption({ label: "Ana Demo" });
  await admin.getByLabel("Estado", { exact: true }).selectOption("pendiente");
  const datosFiltrados = admin.waitForResponse((r) => r.url().includes("/api/v1/dashboard?") && r.url().includes("estado=pendiente"));
  await boton(admin, "Aplicar").click();
  const { datos: segmento } = await (await datosFiltrados).json();
  assert.equal(segmento.indicadores.tareas, segmento.indicadores.pendientes);
  assert.ok(segmento.indicadores.tareas > 0);
  await visible(admin.getByRole("heading", { name: "Finalizadas por semana" }));
  await admin.getByText("Ver datos de tareas por estado", { exact: true }).click();
  await visible(admin.getByRole("row", { name: new RegExp("Pendiente " + segmento.indicadores.tareas) }));
  await guardar(admin, "10-dashboard-proyecto");
  paso("Tres gráficos renderizan datos reales y los filtros actualizan sus tablas accesibles");
  const accesosProyectos = [];
  const registrarProyecto = (req) => {
    const { pathname } = new URL(req.url());
    if (pathname.startsWith("/api/v1/proyectos")) accesosProyectos.push(pathname);
  };
  admin.on("request", registrarProyecto);
  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Proyectos").click();
  await visible(encabezado(admin, "Proyectos"));
  await visible(link(admin, "Portal estudiantil"));
  admin.off("request", registrarProyecto);
  console.log(JSON.stringify({ listadoProyectos: { peticionesHttp: accesosProyectos.length, tarjetas: 3 } }));
  if (!diagnostico) assert.equal(accesosProyectos.length, 1);
  await boton(admin, "Crear proyecto").click();
  await formulario(admin).getByLabel("Nombre del proyecto").fill("Portal de admisiones");
  await formulario(admin).getByLabel("Descripción").fill("Entrega coordinada de requisitos y revisión de solicitudes.");
  await formulario(admin).getByLabel("Fecha de inicio").fill("2020-01-01");
  await formulario(admin).getByLabel("Líder responsable").selectOption({ label: "Elena Demo" });
  await boton(formulario(admin), "Crear proyecto").click();
  await visible(encabezado(admin, "Portal de admisiones"));
  const proyecto = admin.url().split("#")[1];
  await boton(admin, "Editar proyecto").click();
  await formulario(admin).getByLabel("Descripción").fill("El equipo coordina solicitudes, calendario y seguimiento de admisiones.");
  await boton(formulario(admin), "Guardar cambios").click();
  await aviso(admin, "Proyecto actualizado.");
  await boton(admin, "Archivar").click();
  await boton(formulario(admin), "Archivar").click();
  await aviso(admin, "Proyecto archivado.");
  await boton(admin, "Restaurar").click();
  await boton(formulario(admin), "Restaurar").click();
  await aviso(admin, "Proyecto restaurado.");
  await admin.setViewportSize({ width: 1280, height: 820 });
  await admin.goto(base + "#/proyectos");
  await visible(encabezado(admin, "Proyectos"));
  await boton(admin, "Tabla").click();
  await visible(admin.getByRole("table"));
  await boton(admin, "Tarjetas").click();
  await visible(link(admin, "Portal de admisiones"));
  await guardar(admin, "04-proyectos-laptop");
  paso("Proyecto real creado, editado, archivado y restaurado, con vistas de tabla y tarjetas");

  const lider = await sesion("elena");
  assert.equal(await link(lider, "Usuarios").count(), 0);
  await lider.goto(base + "#" + proyecto);
  await visible(encabezado(lider, "Portal de admisiones"));
  await boton(lider, "Agregar integrante").click();
  await formulario(lider).getByLabel("Cuenta").selectOption({ label: "Ana Demo" });
  await boton(formulario(lider), "Agregar integrante").click();
  await aviso(lider, "Integrante agregado.");
  await link(lider, "Equipos").click();
  await boton(lider, "Crear equipo").click();
  await formulario(lider).getByLabel("Nombre del equipo").fill("Admisiones y soporte");
  await formulario(lider).getByLabel("Descripción").fill("Acompañamiento a participantes.");
  await boton(formulario(lider), "Crear equipo").click();
  await visible(encabezado(lider, "Admisiones y soporte"));
  await boton(lider, "Editar equipo").click();
  await formulario(lider).getByLabel("Descripción").fill("Revisión y acompañamiento de solicitudes.");
  await boton(formulario(lider), "Guardar cambios").click();
  await aviso(lider, "Equipo actualizado.");
  await boton(lider, "Agregar integrante").click();
  await formulario(lider).getByLabel("Integrante del proyecto").selectOption({ label: "Ana Demo" });
  await boton(formulario(lider), "Agregar integrante").click();
  await aviso(lider, "Integrante agregado al equipo.");
  await visible(lider.getByRole("cell", { name: "Ana Demo" }));
  paso("Líder administra integrantes de proyecto y equipo con el directorio autorizado");

  await link(lider, "Tareas").click();
  async function crearTarea(titulo, prioridad, vencimiento) {
    await boton(lider, "Crear tarea").click();
    await formulario(lider).getByLabel("Título").fill(titulo);
    await formulario(lider).getByLabel("Descripción").fill("Verificar los requisitos antes de la publicación.");
    await formulario(lider).getByLabel("Responsable").selectOption({ label: "Ana Demo" });
    await formulario(lider).getByLabel("Prioridad").selectOption(prioridad);
    if (vencimiento) await formulario(lider).getByLabel("Vencimiento").fill(vencimiento);
    await boton(formulario(lider), "Crear tarea").click();
    await visible(encabezado(lider, titulo));
  }
  const vence = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  await crearTarea("Revisar requisitos de admisión", "alta", vence);
  const tarea = lider.url().split("#")[1];
  await boton(lider, "Editar tarea").click();
  await formulario(lider).getByLabel("Prioridad").selectOption("urgente");
  await boton(formulario(lider), "Guardar cambios").click();
  await aviso(lider, "Tarea actualizada.");
  await link(lider, "Tareas").click();
  await crearTarea("Validar calendario de entrevistas", "media", vence);
  const segundaTarea = lider.url().split("#")[1];
  await link(lider, "Kanban").click();
  await visible(encabezado(lider, "Tablero Kanban"));
  const pend = lider.locator(".kanban-lista[data-estado=pendiente]");
  const proceso = lider.locator(".kanban-lista[data-estado=en_proceso]");
  const tarjeta = (zona, titulo) => zona.locator(".tarjeta-kanban").filter({ hasText: titulo });
  const arrastrar = tarjeta(pend, "Revisar requisitos de admisión").locator(".asa-kanban");
  const patch = lider.waitForResponse((r) => r.url().endsWith(tarea + "/estado") && r.request().method() === "PATCH");
  await moverConRaton(lider, arrastrar, proceso);
  assert.equal((await patch).status(), 200, "El arrastre realizó una escritura real.");
  await visible(tarjeta(proceso, "Revisar requisitos de admisión"));
  await oculto(tarjeta(pend, "Revisar requisitos de admisión"));
  await guardar(lider, "05-kanban-escritorio");
  await accesibilidad(lider, "kanban");
  const puertoApi = servidor.address().port;
  await cerrarHttp(servidor);
  servidor = null;
  await pool.end();
  pool = crearPool();
  await confirmarAislamiento(pool);
  const appReiniciada = await crearApp({ pool, config });
  servidor = await new Promise((resolver, rechazar) => {
    const http = createServer(appReiniciada).listen(puertoApi, "127.0.0.1", () => resolver(http));
    http.once("error", rechazar);
  });
  await lider.reload();
  await visible(encabezado(lider, "Inicia sesión"));
  await sesion("elena", lider);
  await visible(tarjeta(proceso, "Revisar requisitos de admisión"));
  const local = await lider.evaluate(() => ({ local: localStorage.length, sesion: sessionStorage.length, cookie: document.cookie }));
  assert.deepEqual(local, { local: 0, sesion: 0, cookie: "" });
  await admin.goto(base + "#" + segundaTarea);
  await boton(admin, "Editar tarea").click();
  await formulario(admin).getByLabel("Prioridad").selectOption("alta");
  await boton(formulario(admin), "Guardar cambios").click();
  await aviso(admin, "Tarea actualizada.");
  const final = lider.locator(".kanban-lista[data-estado=finalizado]");
  const conflicto = lider.waitForResponse((r) => r.url().endsWith(segundaTarea + "/estado") && r.request().method() === "PATCH");
  await moverConRaton(lider, tarjeta(pend, "Validar calendario de entrevistas").locator(".asa-kanban"), final);
  assert.equal((await conflicto).status(), 409);
  await aviso(lider, "La tarea cambió. Se restauró su posición. Actualiza el tablero para continuar.");
  await visible(tarjeta(pend, "Validar calendario de entrevistas"));
  await oculto(tarjeta(final, "Validar calendario de entrevistas"));
  await boton(lider, "Actualizar tablero").click();
  await visible(tarjeta(pend, "Validar calendario de entrevistas").getByText("Alta", { exact: true }));
  paso("Un conflicto simultáneo devuelve 409 y restaura visualmente la tarjeta");
  paso("Tareas y arrastre SortableJS persistentes después de reiniciar Express y recargar el navegador");

  const colab = await sesion("ana");
  assert.equal(await link(colab.getByRole("navigation", { name: "Navegación principal" }), "Reportes").count(), 0);
  await colab.goto(base + "#/reportes");
  await visible(colab.getByText("Acceso restringido", { exact: true }));
  await colab.goto(base + "#/usuarios");
  await visible(colab.getByText("Acceso restringido", { exact: true }));
  await colab.goto(base + "#/proyectos/20000000-0000-4000-8000-000000000002");
  await visible(colab.getByText("Vista no disponible", { exact: true }));
  await colab.goto(base + "#/proyectos");
  await visible(link(colab, "Portal de admisiones"));
  assert.equal(await link(colab, "Jornada comunitaria").count(), 0);
  await colab.goto(base + "#" + tarea);
  await visible(encabezado(colab, "Revisar requisitos de admisión"));
  assert.equal(await boton(colab, "Editar tarea").count(), 0);
  assert.equal(await colab.getByRole("heading", { name: "Historial de la tarea" }).count(), 0);
  await boton(colab, "Añadir comentario").click();
  await formulario(colab).getByLabel("Comentario", { exact: true }).fill("<b>Revisión de documentos</b>");
  await boton(formulario(colab), "Publicar comentario").click();
  await aviso(colab, "Comentario publicado.");
  await visible(colab.getByText("<b>Revisión de documentos</b>", { exact: true }));
  assert.equal(await colab.locator(".eventos b").count(), 0);
  await boton(colab, "Editar comentario").click();
  await formulario(colab).getByLabel("Comentario", { exact: true }).fill("Documentos revisados. Confirmaré los requisitos pendientes.");
  await boton(formulario(colab), "Guardar cambios").click();
  await aviso(colab, "Comentario actualizado.");
  await boton(colab, "Cambiar estado").focus();
  await colab.keyboard.press("Enter");
  await formulario(colab).getByLabel("Estado de destino").selectOption("finalizado");
  await boton(formulario(colab), "Mover tarea").focus();
  await colab.keyboard.press("Enter");
  await aviso(colab, "Estado de la tarea guardado.");
  await visible(colab.getByText("Finalizado", { exact: true }));
  await lider.goto(base + "#" + tarea);
  await visible(lider.getByRole("heading", { name: "Historial de la tarea" }));
  await visible(lider.getByText("En proceso → Finalizado", { exact: true }));
  await visible(lider.getByText("Documentos revisados. Confirmaré los requisitos pendientes.", { exact: true }));
  await guardar(lider, "06-tarea-historial");
  paso("Permisos por rol y proyecto, comentarios en texto plano e historial de un movimiento por teclado");

  await colab.goto(base + "#/notificaciones");
  await visible(encabezado(colab, "Notificaciones"));
  await visible(colab.getByText("Te asignaron una tarea", { exact: true }).first());
  await boton(colab, "Marcar como leída").first().click();
  await aviso(colab, "Aviso marcado como leído.");
  await colab.goto(base + "#/calendario");
  await visible(encabezado(colab, "Calendario"));
  await visible(link(colab, "Validar calendario de entrevistas").first());
  await guardar(colab, "07-calendario");
  await colab.goto(base + "#/actividad");
  await visible(encabezado(colab, "Mi actividad"));
  await visible(colab.getByText("Estado de tarea actualizado", { exact: true }).first());
  await colab.getByLabel("Vencimiento", { exact: true }).selectOption("proxima");
  await boton(colab, "Aplicar").click();
  await visible(colab.getByRole("table", { name: "" }).getByText("Validar calendario de entrevistas", { exact: true }));
  paso("Avisos persistentes, lectura, calendario y filtro de próximos vencimientos");

  await admin.setViewportSize({ width: 820, height: 1024 });
  await admin.goto(base + "#/inicio");
  await visible(encabezado(admin, "Inicio"));
  await boton(admin, "Menú").click();
  await visible(admin.getByRole("navigation", { name: "Navegación principal" }));
  await guardar(admin, "08-navegacion-tablet");
  await admin.keyboard.press("Escape");
  await oculto(admin.getByRole("navigation", { name: "Navegación principal" }));
  await colab.setViewportSize({ width: 390, height: 844 });
  await colab.goto(base + "#" + proyecto + "/kanban");
  await visible(encabezado(colab, "Tablero Kanban"));
  await boton(colab, "Finalizado").click();
  await guardar(colab, "09-kanban-movil");
  await colab.goto(base + "#/inicio");
  await visible(colab.getByRole("heading", { name: "Tareas por estado" }));
  await guardar(colab, "12-dashboard-movil");
  await accesibilidad(colab, "dashboard-movil");
  for (const p of [admin, colab, lider]) {
    const desborde = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(desborde, false, "La página no desborda el ancho de la ventana.");
  }
  paso("Escritorio, laptop, tablet y móvil con navegación y desbordamiento interno controlado");

  await admin.setViewportSize(viewport);
  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Reportes").click();
  await visible(encabezado(admin, "Reportes"));
  await admin.getByLabel("Tipo de reporte").selectOption("tareas");
  await admin.getByLabel("Proyecto", { exact: true }).selectOption({ label: "Portal estudiantil" });
  await visible(admin.getByRole("heading", { name: "Detalle de tareas" }));
  await visible(admin.getByText("22 filas", { exact: true }));
  await boton(admin, "Siguiente").click();
  await visible(admin.getByText("Página 2 de 2", { exact: false }));
  const pdf = admin.waitForEvent("download");
  await boton(admin, "Descargar PDF").click();
  const pdfDescargado = await pdf;
  assert.equal(pdfDescargado.suggestedFilename(), "taskflow-tareas.pdf");
  const bytesPdf = await readFile(await pdfDescargado.path());
  assert.equal(bytesPdf.subarray(0, 5).toString(), "%PDF-");
  const xlsx = admin.waitForEvent("download");
  await boton(admin, "Descargar Excel").click();
  const excelDescargado = await xlsx;
  assert.equal(excelDescargado.suggestedFilename(), "taskflow-tareas.xlsx");
  const bytesXlsx = await readFile(await excelDescargado.path());
  assert.equal(bytesXlsx.subarray(0, 2).toString(), "PK");
  if (canal === "msedge") {
    await writeFile(resolve(evidencia, "reporte-qa.pdf"), bytesPdf);
    await writeFile(resolve(evidencia, "reporte-qa.xlsx"), bytesXlsx);
  }
  await guardar(admin, "11-reportes-escritorio");
  await accesibilidad(admin, "reporte-paginado");
  await boton(admin, "Limpiar").click();
  await visible(admin.getByRole("heading", { name: "Resumen general" }));
  paso("Vista previa paginada y descargas reales PDF/XLSX con el mismo filtro");
  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Bitácora").click();
  await visible(encabezado(admin, "Bitácora"));
  await visible(admin.getByRole("cell", { name: "Reporte exportado", exact: true }).first());
  await lider.goto(base + "#/reportes?proyectoId=" + proyecto.split("/").at(-1));
  await visible(encabezado(lider, "Reportes"));
  await lider.getByLabel("Tipo de reporte").selectOption("tareas");
  await boton(lider, "Aplicar").click();
  await visible(lider.getByText("2 filas", { exact: true }));
  const liderPdf = lider.waitForEvent("download");
  await boton(lider, "Descargar PDF").click();
  assert.equal((await liderPdf).suggestedFilename(), "taskflow-tareas.pdf");
  paso("El administrador verifica la exportación en bitácora y el líder descarga solo su ámbito");
  await admin.locator(".cuenta summary").click();
  await boton(admin, "Usar tema claro").click();
  await admin.waitForFunction(() => document.documentElement.dataset.bsTheme === "light");
  await admin.reload();
  await visible(encabezado(admin, "Inicia sesión"));
  await sesion("admin", admin);
  assert.deepEqual(await admin.evaluate(() => ({ tema: document.documentElement.dataset.bsTheme, claves: Object.keys(localStorage) })),
    { tema: "light", claves: ["taskflow.tema"] });
  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Inicio").click();
  await visible(admin.getByRole("heading", { name: "Tareas por estado" }));
  await guardar(admin, "13-dashboard-tema-claro");
  await accesibilidad(admin, "dashboard-claro");
  paso("Preferencia de tema claro persiste separada de la sesión");

  await verificarAvance(admin);
  await verificarGantt({ admin, lider, colab, base, pool, paso, accesibilidad, guardar });
  await verificarSubtareas({ lider, colab, base, pool, paso, accesibilidad, guardar });
  await verificarAdjuntos({ lider, colab, base, paso, accesibilidad, guardar });
  await verificarDependencias({ lider, base, pool, paso, accesibilidad, guardar, moverConRaton });
  await admin.locator(".cuenta summary").click();
  await link(admin, "Mi perfil").click();
  await visible(encabezado(admin, "Mi perfil"));
  await admin.locator(".cuenta summary").click();
  await boton(admin, "Cerrar sesión").click();
  await visible(encabezado(admin, "Inicia sesión"));
  const maraSesion = await sesion("mara");
  await maraSesion.goto(base + "#/perfil");
  await visible(encabezado(maraSesion, "Mi perfil"));
  await boton(maraSesion, "Cambiar contraseña").click();
  const nuevaClave = randomBytes(24).toString("hex");
  await formulario(maraSesion).getByLabel("Contraseña actual").fill(claveDemo());
  await formulario(maraSesion).getByLabel("Contraseña nueva").fill(nuevaClave);
  await boton(formulario(maraSesion), "Guardar cambios").click();
  await visible(maraSesion.getByText("Contraseña actualizada. Inicia sesión con la nueva contraseña.", { exact: true }));
  await sesion("mara", maraSesion, nuevaClave);
  await visible(encabezado(maraSesion, "Mi perfil"));
  await pool.query("UPDATE public.sesiones SET revocada_en=clock_timestamp() WHERE usuario_id=(SELECT id FROM public.usuarios WHERE correo=$1) AND revocada_en IS NULL",
    [correoDemo("ana")]);
  await boton(colab, "Actualizar estadísticas").click();
  await visible(colab.getByText("Tu sesión terminó. Inicia sesión de nuevo para continuar.", { exact: true }));
  paradaIntencional = true;
  await cerrarHttp(servidor);
  servidor = null;
  await lider.goto(base + "#/inicio");
  await visible(lider.getByText("No se pudo cargar la vista", { exact: true }));
  await visible(lider.getByText("El servidor de TaskFlow no está disponible en este momento.", { exact: true }));
  assert.deepEqual(excepciones, [], "Sin excepciones JavaScript sin manejar.");
  assert.deepEqual(consola, [], "Sin errores inesperados en consola.");
  assert.deepEqual([...httpFallidos.keys()].filter((estado) => !estado.endsWith("-indisponibilidad") &&
    !respuestasEsperadas.has(Number(estado))), [], "Solo fallos HTTP previstos.");
  if (!diagnostico) assert.deepEqual(escaneos.flatMap((e) => e.fallos), [], "Reglas de accesibilidad verificadas.");
  paso("Perfil, cambio de contraseña, cierre de sesión real, revocación y mensaje ante caída de Express");
  console.log(JSON.stringify({ navegador: browser.version(), recorridos: notas.length, capturas,
    accesibilidad: escaneos.length, httpPrevistos: Object.fromEntries(httpFallidos) }));
} finally {
  if (browser) await browser.close();
  if (vite) await vite.close();
  if (servidor) await cerrarHttp(servidor);
  await pool.end();
}
