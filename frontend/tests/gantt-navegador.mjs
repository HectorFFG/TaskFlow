import assert from "node:assert/strict";
import { claveDemo, correoDemo } from "../../backend/tests/soporte.js";

const boton = (pagina, nombre) => pagina.getByRole("button", { name: nombre, exact: true });
const link = (pagina, nombre) => pagina.getByRole("link", { name: nombre, exact: true });
const visible = (locator) => locator.waitFor({ state: "visible" });
const fila = (pagina, titulo) => pagina.locator(".gantt-fila").filter({ has: link(pagina, titulo) });

export async function verificarGantt({ admin, lider, colab, base, pool, paso, accesibilidad, guardar }) {
  async function pedir(ruta, method, datos, actor, codigo = 200) {
    const respuesta = await fetch(new URL("api/v1" + ruta, base), { method,
      headers: { ...(actor && { Authorization: "Bearer " + actor.accessToken }), ...(datos && { "Content-Type": "application/json" }) },
      body: datos && JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();
    assert.equal(respuesta.status, codigo, [method, ruta, cuerpo.codigo].filter(Boolean).join(" "));
    return cuerpo.datos;
  }
  const token = (alias) => pedir("/auth/login", "POST", { correo: correoDemo(alias), contrasena: claveDemo() });
  const [administrador, directora, miembro] = await Promise.all([token("admin"), token("elena"), token("ana")]);
  const { rows: [{ hoy }] } = await pool.query("SELECT ((current_timestamp AT TIME ZONE 'America/Tegucigalpa')::date)::text AS hoy");
  const dia = (desfase) => new Date(Date.parse(hoy + "T00:00:00Z") + desfase * 86400000).toISOString().slice(0, 10);
  const nombreProyecto = "Proyecto de prueba Gantt";
  const proyecto = await pedir("/proyectos", "POST", { nombre: nombreProyecto, descripcion: "Verificación del cronograma",
    fechaInicio: dia(-50), fechaFin: dia(100), liderId: directora.usuario.id }, administrador, 201);
  const ruta = "/proyectos/" + proyecto.id;
  await pedir(ruta + "/integrantes", "POST", { usuarioId: miembro.usuario.id }, directora, 201);
  const crear = (titulo, datos) => pedir(ruta + "/tareas", "POST", { titulo, ...datos }, directora, 201);
  const tarea = await crear("Especificación Gantt", { fechaInicio: dia(0), fechaVencimiento: dia(0),
    prioridad: "alta", responsableId: miembro.usuario.id });
  const vencida = await crear("Verificación atrasada", { fechaInicio: dia(-2), fechaVencimiento: dia(-1) });
  const completa = await crear("Entrega terminada", { fechaInicio: dia(-1), fechaVencimiento: dia(1) });
  for (const [tarjeta, estado] of [[vencida, "en_proceso"], [completa, "finalizado"]]) {
    const url = ruta + "/tareas/" + tarjeta.id;
    const { version } = await pedir(url, "GET", null, directora);
    await pedir(url + "/estado", "PATCH", { version, estado }, directora);
  }
  await crear("Pendiente de fecha", { fechaInicio: dia(0) });
  await crear("Preparar siguiente periodo", { fechaInicio: dia(90), fechaVencimiento: dia(91) });

  await link(admin.getByRole("navigation", { name: "Navegación principal" }), "Gantt").click();
  const selector = admin.getByLabel("Proyecto", { exact: true });
  await selector.selectOption(proyecto.id);
  const region = admin.getByRole("region", { name: "Cronograma de tareas" });
  await visible(fila(admin, tarea.titulo));
  assert.equal(await region.locator(".gantt-fila").count(), 5);
  await visible(fila(admin, tarea.titulo).getByText("Duración 1 día", { exact: true }));
  await visible(fila(admin, vencida.titulo).locator(".gantt-barra.vencida"));
  await visible(fila(admin, completa.titulo).locator(".gantt-barra.finalizado"));
  await visible(fila(admin, "Pendiente de fecha").getByText("Sin programación suficiente"));
  await visible(region.locator(".gantt-cabecera .gantt-hoy"));
  await boton(admin, "Días").click();
  assert.equal(await boton(admin, "Días").getAttribute("aria-pressed"), "true");
  assert.equal(await region.locator(".gantt-cabecera .gantt-division").count(), 14);
  const proporcion = await fila(admin, tarea.titulo).locator(".gantt-barra").evaluate((barra) =>
    barra.getBoundingClientRect().width / barra.parentElement.getBoundingClientRect().width);
  assert.ok(Math.abs(proporcion - 1 / 14) < 0.001, "La barra ocupa un día real en escala diaria.");
  const intervalo = admin.locator(".gantt-intervalo");
  const original = await intervalo.textContent();
  await boton(admin, "Periodo siguiente").click();
  assert.notEqual(await intervalo.textContent(), original);
  await boton(admin, "Periodo anterior").click();
  assert.equal(await intervalo.textContent(), original);
  await boton(fila(admin, "Preparar siguiente periodo"), "Ir a sus fechas").click();
  await visible(fila(admin, "Preparar siguiente periodo").locator(".gantt-barra"));
  await admin.getByLabel("Ir a fecha", { exact: true }).fill(dia(0));
  await visible(fila(admin, tarea.titulo).locator(".gantt-barra"));
  await boton(admin, "Meses").click();
  assert.equal(await region.locator(".gantt-cabecera .gantt-division").count(), 8);
  await boton(admin, "Semanas").click();
  await boton(admin, "Hoy").click();
  await visible(fila(admin, tarea.titulo).locator(".gantt-barra"));
  await accesibilidad(admin, "gantt-claro");
  await admin.locator(".cuenta summary").click();
  await boton(admin, "Usar tema oscuro").click();
  await admin.keyboard.press("Escape");
  await visible(fila(admin, tarea.titulo).locator(".gantt-barra"));
  await accesibilidad(admin, "gantt-oscuro");
  await guardar(admin, "16-gantt-escritorio");
  paso("Gantt muestra fechas, duración inclusiva, estados, retrasos, tareas incompletas y tres escalas navegables");

  await admin.getByLabel("Responsable", { exact: true }).selectOption(miembro.usuario.id);
  await admin.getByLabel("Prioridad", { exact: true }).selectOption("alta");
  await admin.getByLabel("Estado", { exact: true }).selectOption("pendiente");
  await boton(admin, "Aplicar").click();
  await visible(fila(admin, tarea.titulo));
  assert.equal(await region.locator(".gantt-fila").count(), 1);
  await admin.getByLabel("Estado", { exact: true }).selectOption("finalizado");
  await boton(admin, "Aplicar").click();
  await visible(admin.getByText("Sin tareas para estos filtros"));
  await selector.selectOption({ label: "Biblioteca digital" });
  await visible(admin.getByText("Sin tareas en el cronograma"));
  await selector.selectOption({ label: "Inventario de taller (archivado)" });
  await visible(region);
  assert.equal(await boton(region, "Editar fechas").count(), 0);
  paso("Gantt cambia de proyecto, combina los filtros y distingue proyectos vacíos y archivados");

  const hash = "#/gantt?proyectoId=" + proyecto.id;
  await colab.goto(base + hash);
  await visible(fila(colab, tarea.titulo));
  assert.equal(await colab.locator(".gantt-fila").count(), 1);
  assert.equal(await boton(colab, "Editar fechas").count(), 0);
  const detalle = ruta + "/tareas/" + tarea.id;
  const { version: anterior } = await pedir(detalle, "GET", null, directora);
  await pedir(detalle, "PATCH", { version: anterior, fechaInicio: dia(0) }, miembro, 403);
  await pedir(ruta + "/tareas", "GET", null, null, 401);
  const ajeno = "/proyectos/20000000-0000-4000-8000-000000000002/tareas";
  await pedir(ajeno, "GET", null, miembro, 404);
  await pedir(ajeno + "/" + tarea.id, "PATCH", { version: tarea.version, fechaInicio: dia(0) }, directora, 404);
  await pedir(detalle, "PATCH", { version: anterior, fechaInicio: dia(-51) }, administrador, 422);

  await lider.goto(base + hash);
  await boton(fila(lider, tarea.titulo), "Editar fechas").click();
  const dialogo = lider.getByRole("dialog");
  await dialogo.getByLabel("Fecha de inicio").fill(dia(1));
  await boton(dialogo, "Confirmar fechas").click();
  await visible(dialogo.getByRole("alert"));
  assert.equal((await pedir(detalle, "GET", null, directora)).fechaInicio, dia(0));
  await dialogo.getByLabel("Fecha de vencimiento").fill(dia(3));
  await boton(dialogo, "Confirmar fechas").click();
  await visible(fila(lider, tarea.titulo).getByText("Duración 3 días", { exact: true }));
  const guardada = await pedir(detalle, "GET", null, directora);
  assert.deepEqual([guardada.fechaInicio, guardada.fechaVencimiento], [dia(1), dia(3)]);
  await pedir(detalle, "PATCH", { version: anterior, fechaInicio: dia(0) }, administrador, 409);
  const { rows: [registro] } = await pool.query("SELECT cambios FROM public.bitacora_actividades WHERE entidad_id=$1 AND actor_id=$2 AND accion='editar_tarea'",
    [tarea.id, directora.usuario.id]);
  assert.deepEqual(registro.cambios.fechaInicio, { anterior: dia(0), nuevo: dia(1) });
  assert.deepEqual(registro.cambios.fechaVencimiento, { anterior: dia(0), nuevo: dia(3) });
  paso("Gantt verifica los tres roles, rechaza fechas y versiones inválidas y conserva el cambio autorizado en la bitácora");

  await lider.setViewportSize({ width: 390, height: 844 });
  const movil = lider.getByRole("region", { name: "Cronograma de tareas" });
  assert.equal(await lider.locator(".gantt-filtros").getAttribute("open"), null);
  assert.ok(await movil.evaluate((zona) => zona.scrollWidth > zona.clientWidth));
  assert.ok(await lider.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const ficha = movil.locator(".gantt-cabecera .gantt-ficha");
  const xInicial = (await ficha.boundingBox()).x;
  await movil.press("ArrowRight");
  await lider.waitForFunction(() => document.querySelector(".gantt-scroll").scrollLeft > 0);
  assert.equal((await ficha.boundingBox()).x, xInicial, "La columna de tareas se mantiene fija al desplazar el calendario.");
  await movil.evaluate((zona) => { zona.scrollLeft = 0; });
  await accesibilidad(lider, "gantt-movil");
  await guardar(lider, "17-gantt-movil");
  await lider.setViewportSize({ width: 1440, height: 960 });
  await fila(lider, tarea.titulo).getByRole("link", { name: /^Abrir detalle de Especificación Gantt/ }).click();
  await visible(lider.getByRole("heading", { level: 1, name: tarea.titulo }));
  await link(lider.getByRole("navigation", { name: "Secciones del proyecto" }), "Gantt").click();
  await link(lider, "Kanban del proyecto").click();
  await visible(lider.getByRole("heading", { name: "Tablero Kanban" }));
  await visible(link(lider, tarea.titulo));
  await colab.goto(base + "#/inicio");
  await visible(boton(colab, "Actualizar estadísticas"));
  paso("Gantt controla el desplazamiento móvil y enlaza el detalle y Kanban de las mismas tareas");
}
