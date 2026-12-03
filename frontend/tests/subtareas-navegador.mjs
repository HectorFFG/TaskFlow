import assert from "node:assert/strict";
import { claveDemo, correoDemo } from "../../backend/tests/soporte.js";

const boton = (pagina, nombre) => pagina.getByRole("button", { name: nombre, exact: true });
const link = (pagina, nombre) => pagina.getByRole("link", { name: nombre, exact: true });
const visible = (elemento) => elemento.waitFor({ state: "visible" });
const fila = (pagina, titulo) => pagina.getByRole("listitem", { name: titulo, exact: true });

export async function verificarSubtareas({ lider, colab, base, pool, paso, accesibilidad, guardar }) {
  async function pedir(ruta, metodo, datos, token, codigo = 200) {
    const respuesta = await fetch(new URL("api/v1" + ruta, base), { method: metodo,
      headers: { ...(token && { Authorization: "Bearer " + token }), ...(datos && { "Content-Type": "application/json" }) },
      body: datos && JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();
    assert.equal(respuesta.status, codigo, [metodo, ruta, cuerpo.codigo].filter(Boolean).join(" "));
    return cuerpo.datos;
  }
  const credenciales = (alias) => ({ correo: correoDemo(alias), contrasena: claveDemo() });
  const [directora, colaboradora] = await Promise.all([
    pedir("/auth/login", "POST", credenciales("elena")), pedir("/auth/login", "POST", credenciales("ana")),
  ]);
  const proyectoId = "20000000-0000-4000-8000-000000000001";
  const proyecto = "/proyectos/" + proyectoId;
  const { rows: [{ hoy }] } = await pool.query("SELECT ((current_timestamp AT TIME ZONE 'America/Tegucigalpa')::date)::text AS hoy");
  const padre = await pedir(proyecto + "/tareas", "POST", {
    titulo: "Checklist de coordinación", responsableId: colaboradora.usuario.id, fechaInicio: hoy, fechaVencimiento: hoy,
  }, directora.accessToken, 201);
  const ruta = proyecto + "/tareas/" + padre.id;
  const dialogo = lider.getByRole("dialog");
  const avance = await pedir(proyecto + "/avance", "GET", null, directora.accessToken);

  await lider.goto(base + "#" + ruta);
  await visible(lider.getByText("Sin subtareas", { exact: true }));
  async function agregar(titulo) {
    await boton(lider, "Crear subtarea").click();
    await dialogo.getByLabel("Título").fill(titulo);
    await dialogo.getByLabel("Descripción").fill("Actividad de la demostración aislada");
    await boton(dialogo, "Crear subtarea").click();
    await visible(fila(lider, titulo));
  }
  await agregar("Confirmar sala");
  await agregar("Revisar horarios");
  await agregar("Preparar material");
  await boton(fila(lider, "Confirmar sala"), "Editar").click();
  await dialogo.getByLabel("Título").fill("Confirmar aula");
  await boton(dialogo, "Guardar cambios").click();
  await visible(fila(lider, "Confirmar aula"));
  await boton(fila(lider, "Preparar material"), "Subir").click();
  const items = lider.getByRole("list", { name: "Lista de subtareas" }).getByRole("listitem");
  await visible(items.nth(1).getByRole("checkbox", { name: "Preparar material" }));
  await boton(fila(lider, "Revisar horarios"), "Eliminar").click();
  await boton(dialogo, "Cancelar").click();
  await visible(fila(lider, "Revisar horarios"));
  await boton(fila(lider, "Revisar horarios"), "Eliminar").click();
  await boton(dialogo, "Eliminar subtarea").click();
  await visible(lider.getByText("0 de 2 completadas", { exact: true }));
  paso("Subtareas muestra el estado vacío y permite crear, editar, reordenar y confirmar la eliminación");

  await colab.goto(base + "#" + ruta);
  const primera = colab.getByRole("checkbox", { name: "Confirmar aula" });
  const segunda = colab.getByRole("checkbox", { name: "Preparar material" });
  await visible(primera);
  assert.equal(await boton(colab, "Crear subtarea").count(), 0);
  assert.equal(await boton(fila(colab, "Confirmar aula"), "Editar").count(), 0);
  await primera.press("Space");
  await visible(colab.getByText("1 de 2 completadas", { exact: true }));
  assert.equal(await colab.getByRole("progressbar", { name: "Cumplimiento de subtareas" }).getAttribute("value"), "50");
  await visible(fila(colab, "Confirmar aula").getByText(/Completada por Ana Demo/));
  async function marcarMaterial(completada) {
    const respuesta = colab.waitForResponse((r) => r.url().endsWith("/cumplimiento") && r.request().method() === "PATCH");
    await fila(colab, "Preparar material").locator("label").click();
    const result = await respuesta;
    assert.equal(result.status(), 200);
    assert.equal(result.request().postDataJSON().completada, completada, "La casilla envió el estado solicitado.");
    const { datos } = await result.json();
    assert.equal(datos.titulo, "Preparar material");
    assert.equal(datos.completada, completada);
  }
  await marcarMaterial(true);
  await visible(colab.getByText("2 de 2 completadas", { exact: true }));
  await marcarMaterial(false);
  await visible(colab.getByText("1 de 2 completadas", { exact: true }));
  assert.deepEqual(await pedir(proyecto + "/avance", "GET", null, directora.accessToken), avance);
  assert.equal((await pedir(ruta, "GET", null, directora.accessToken)).estado, "pendiente");
  await pedir(ruta + "/estado", "PATCH", { estado: "finalizado", version: padre.version }, directora.accessToken);
  await lider.goto(base + "#" + proyecto + "/kanban");
  const tarjeta = lider.locator(".tarjeta-kanban").filter({ has: link(lider, padre.titulo) });
  await visible(tarjeta.getByText("1/2 subtareas completadas", { exact: true }));
  await link(tarjeta, padre.titulo).click();
  await visible(lider.getByText("La tarea principal está finalizada y todavía tiene subtareas pendientes.", { exact: true }));
  await accesibilidad(lider, "subtareas-escritorio");
  await guardar(lider, "18-subtareas-escritorio");
  await lider.locator(".cuenta summary").click();
  await boton(lider, "Usar tema claro").click();
  await lider.keyboard.press("Escape");
  await visible(lider.getByText("1 de 2 completadas", { exact: true }));
  await accesibilidad(lider, "subtareas-claro");
  paso("El cumplimiento conserva el avance oficial, identifica al actor y actualiza la tarjeta Kanban y la advertencia");

  await colab.setViewportSize({ width: 390, height: 844 });
  await colab.goto(base + "#/gantt?proyectoId=" + proyectoId + "&responsableId=" + colaboradora.usuario.id);
  const barra = colab.getByRole("link", { name: /^Abrir detalle de Checklist de coordinación/ });
  await barra.click();
  await visible(colab.getByText("1 de 2 completadas", { exact: true }));
  assert.equal(await primera.isChecked(), true);
  assert.equal(await segunda.isChecked(), false);
  assert.ok(await colab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await accesibilidad(colab, "subtareas-movil");
  await guardar(colab, "19-subtareas-movil");
  await colab.goto(base + "#/inicio");
  await visible(boton(colab, "Actualizar estadísticas"));
  paso("Gantt abre el detalle de la misma tarea y la lista conserva su estado y distribución en móvil");
}
