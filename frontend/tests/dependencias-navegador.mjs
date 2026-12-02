import assert from "node:assert/strict";
import { claveDemo, correoDemo } from "../../backend/tests/soporte.js";

const boton = (pagina, nombre) => pagina.getByRole("button", { name: nombre, exact: true });
const visible = (elemento) => elemento.waitFor({ state: "visible" });

export async function verificarDependencias({ lider, base, pool, paso, accesibilidad, guardar, moverConRaton }) {
  async function pedir(ruta, method, datos, token, codigo = 200) {
    const respuesta = await fetch(new URL("api/v1" + ruta, base), { method,
      headers: { ...(token && { Authorization: "Bearer " + token }), ...(datos && { "Content-Type": "application/json" }) },
      body: datos && JSON.stringify(datos),
    });
    const cuerpo = await respuesta.json();
    assert.equal(respuesta.status, codigo, [method, ruta, cuerpo.codigo].filter(Boolean).join(" "));
    return cuerpo.datos;
  }
  const ingresar = (alias) => pedir("/auth/login", "POST", { correo: correoDemo(alias), contrasena: claveDemo() });
  const [{ accessToken, usuario }, administrador] = await Promise.all([ingresar("elena"), ingresar("admin")]);
  const { rows: [fechas] } = await pool.query(`SELECT hoy::text, (hoy+2)::text AS inicio, (hoy+5)::text AS fin
    FROM (SELECT (current_timestamp AT TIME ZONE 'America/Tegucigalpa')::date AS hoy) f`);
  const { id: proyectoId } = await pedir("/proyectos", "POST", { nombre: "Taller de dependencias QA",
    descripcion: "Proyecto aislado para verificar la planificación", liderId: usuario.id,
    fechaInicio: fechas.hoy, fechaFin: fechas.fin }, administrador.accessToken, 201);
  const baseProyecto = "/proyectos/" + proyectoId;
  const crear = (titulo, inicio, fin) => pedir(baseProyecto + "/tareas", "POST", { titulo, fechaInicio: inicio,
    fechaVencimiento: fin, responsableId: usuario.id }, accessToken, 201);
  const anterior = await crear("Definir entregables", fechas.hoy, fechas.inicio);
  const dependiente = await crear("Preparar entrega dependiente", fechas.inicio, fechas.fin);
  const tarea = (id) => baseProyecto + "/tareas/" + id;
  const mover = async (id, estado) => {
    const { version } = await pedir(tarea(id), "GET", null, accessToken);
    return pedir(tarea(id) + "/estado", "PATCH", { version, estado }, accessToken);
  };

  await lider.goto(base + "#" + tarea(dependiente.id));
  const dialogo = lider.getByRole("dialog");
  await boton(lider, "Agregar predecesora").click();
  await dialogo.getByLabel("Tarea predecesora").selectOption(anterior.id);
  await boton(dialogo, "Crear dependencia").click();
  await visible(lider.getByText("Falta finalizar una tarea predecesora.", { exact: true }));
  await visible(lider.getByRole("link", { name: anterior.titulo, exact: true }));
  await visible(lider.getByRole("heading", { name: "Subtareas", exact: true }));
  await visible(lider.getByRole("heading", { name: "Archivos adjuntos", exact: true }));

  await lider.goto(base + "#/gantt?proyectoId=" + proyectoId + "&responsableId=" + usuario.id);
  const fila = lider.locator(`.gantt-fila[data-tarea="${dependiente.id}"]`);
  await visible(fila.getByText("Bloqueada", { exact: true }));
  const control = lider.getByRole("checkbox", { name: "Mostrar conexiones" });
  const linea = lider.locator(".gantt-conexiones .gantt-conexion").first();
  await visible(linea);
  await control.uncheck();
  await linea.waitFor({ state: "detached" });
  await control.check();
  await visible(linea);
  await accesibilidad(lider, "gantt-dependencias");
  await guardar(lider, "22-gantt-dependencias");
  paso("Gantt conecta predecesora y sucesora, conserva sus fechas y permite ocultar las flechas");

  await lider.goto(base + "#" + baseProyecto + "/kanban");
  const tarjeta = lider.locator(`.tarjeta-kanban[data-tarea="${dependiente.id}"]`);
  const enCurso = lider.locator("#kanban-en_proceso .kanban-lista");
  await visible(tarjeta.getByText("Bloqueada", { exact: true }));
  await moverConRaton(lider, tarjeta.locator(".asa-kanban"), enCurso);
  await visible(lider.locator("#avisos").getByText("Falta finalizar una tarea predecesora.", { exact: true }));
  assert.equal(await tarjeta.evaluate((nodo) => nodo.parentElement.dataset.estado), "pendiente");

  await mover(anterior.id, "finalizado");
  await boton(lider, "Actualizar tablero").click();
  await tarjeta.getByText("Bloqueada", { exact: true }).waitFor({ state: "hidden" });
  await visible(tarjeta.locator(".asa-kanban"));
  await mover(anterior.id, "pendiente");
  await moverConRaton(lider, tarjeta.locator(".asa-kanban"), enCurso);
  await visible(lider.locator("#avisos").getByText(/Finaliza las tareas predecesoras/));
  assert.equal(await tarjeta.evaluate((nodo) => nodo.parentElement.dataset.estado), "pendiente");
  await mover(anterior.id, "finalizado");
  await boton(lider, "Actualizar tablero").click();
  await boton(tarjeta, "Cambiar estado").click();
  await dialogo.getByLabel("Estado de destino").selectOption("en_proceso");
  await boton(dialogo, "Mover tarea").click();
  await visible(enCurso.locator(`.tarjeta-kanban[data-tarea="${dependiente.id}"]`));
  paso("Kanban restaura la posición tras un bloqueo visible o devuelto por el servidor y mueve al desbloquear");
}
