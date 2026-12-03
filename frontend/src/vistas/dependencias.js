import "../estilos/dependencias.css";
import { api, todos } from "../api/cliente.js";
import { avisar, boton, el, enlace, icono, panel, vacio } from "../componentes/dom.js";
import { campo, dialogo, opcion } from "../componentes/formularios.js";
import { estadoTarea, rutaProyecto, rutaTarea } from "../dominio.js";

export const motivoBloqueo = (n) => n === 1 ? "Falta finalizar una tarea predecesora." : `Faltan ${n} tareas predecesoras por finalizar.`;

function retirar(ctx, ruta, predecesora) {
  dialogo({ titulo: "Retirar dependencia", descripcion: `La tarea dejará de depender de «${predecesora.titulo}».`,
    peligro: true, accion: "Retirar dependencia",
    enviar: () => api(ruta + "/" + predecesora.relacionId, { method: "DELETE" }),
    alCompletar: () => { avisar("Dependencia retirada."); ctx.recargar(); },
  });
}

function relaciones(titulo, filas, tarea, alRetirar, reservadas = 0) {
  return el("div", { class: "dependencias-columna" }, el("h3", {}, titulo),
    filas.length ? el("ul", { class: "dependencias-lista", role: "list" }, filas.map((fila) => el("li", {},
      el("div", {}, enlace(rutaTarea(tarea.proyectoId, fila.id), fila.titulo), estadoTarea(fila.estado)),
      alRetirar && boton("Retirar", () => alRetirar(fila), { clase: "btn btn-sm btn-outline-light", simbolo: "link-45deg" })))) :
      vacio(reservadas ? "Sin predecesoras visibles" : "Sin relaciones", null, "diagram-2"),
    reservadas > 0 && el("small", { class: "texto-suave" }, "Predecesoras fuera de tu acceso: " + reservadas));
}

export function listaDependencias(ctx, tarea, datos, puedeGestionar) {
  const ruta = rutaTarea(tarea.proyectoId, tarea.id) + "/dependencias";
  const agregar = puedeGestionar && tarea.estado === "pendiente" && boton("Agregar predecesora", async () => {
    agregar.disabled = true;
    try {
      const candidatas = await todos(rutaProyecto(tarea.proyectoId) + "/tareas", {}, ctx.signal);
      if (ctx.signal.aborted) return;
      const existentes = new Set([tarea.id, ...datos.predecesoras.map((fila) => fila.id)]);
      const disponibles = candidatas.filter((fila) => !existentes.has(fila.id));
      if (!disponibles.length) { avisar("Este proyecto no tiene otras tareas para agregar."); return; }
      dialogo({ titulo: "Agregar predecesora", descripcion: "La tarea podrá empezar cuando terminen todas sus predecesoras.",
        campos: [campo("predecesoraId", "Tarea predecesora", { required: true,
          lista: [opcion("", "Selecciona una tarea"), ...disponibles.map((fila) => opcion(fila.id, fila.titulo))] })],
        accion: "Crear dependencia", enviar: (entrada) => api(ruta, { method: "POST", datos: entrada }),
        alCompletar: () => { avisar("Dependencia creada."); ctx.recargar(); },
      });
    } catch (error) {
      if (!ctx.signal.aborted) avisar(error.message, "error");
    } finally {
      agregar.disabled = false;
    }
  }, { clase: "btn btn-primary", simbolo: "plus-lg" });
  return panel("Dependencias", el("div", { class: "dependencias" },
    datos.pendientes > 0 && el("p", { class: "dependencia-aviso" }, icono("lock"), motivoBloqueo(datos.pendientes)),
    el("div", { class: "reparto" }, relaciones("Predecesoras", datos.predecesoras, tarea,
      puedeGestionar && ((fila) => retirar(ctx, ruta, fila)), datos.predecesorasReservadas),
    relaciones("Sucesoras", datos.sucesoras, tarea))), agregar);
}
