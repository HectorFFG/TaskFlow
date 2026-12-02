import Sortable from "sortablejs";
import { api, todos } from "../api/cliente.js";
import { avisar, boton, el, enlace, etiqueta, icono, iniciales, vacio } from "../componentes/dom.js";
import { directorio, estados, prioridadTarea, rutaTarea } from "../dominio.js";
import { contextoProyecto, encabezadoProyecto } from "./proyectos.js";
import { abrirTarea, dialogoEstado, fechaTarea, moverTarea, nombreResponsable } from "./tareas.js";
import { motivoBloqueo } from "./dependencias.js";

export async function kanban(ctx) {
  const { base, proyecto, gestiona, editable } = await contextoProyecto(ctx);
  const pagina = ctx.filtros.pagina ?? 1;
  const [{ datos: tablero }, integrantes] = await Promise.all([
    api(base + "/kanban", { filtros: { limite: 100, pagina }, signal: ctx.signal }),
    todos(base + "/integrantes", {}, ctx.signal),
  ]);
  const nombres = directorio(integrantes);
  const tarjetas = new Map(tablero.columnas.flatMap((col) => col.tareas.map((t) => [t.id, t])));
  const maxPaginas = Math.max(1, ...tablero.columnas.map((col) => col.paginacion.totalPaginas));
  const permiteArrastre = proyecto.estado === "activo" && maxPaginas === 1;
  const scroll = el("div", { class: "tablero-scroll", tabindex: "0", role: "region", "aria-label": "Columnas Kanban" });
  const columnas = tablero.columnas.map(({ estado, tareas, paginacion }) => {
    const lista = el("ol", { class: "kanban-lista", "data-estado": estado, "aria-label": estados[estado] },
      tareas.map((t) => tarjeta(ctx, t, nombres, permiteArrastre, proyecto.estado === "activo", gestiona)));
    const col = el("section", { class: "kanban-columna " + estado, id: "kanban-" + estado },
      el("div", { class: "kanban-cabecera" }, el("h2", {}, el("span", { class: "punto" }), estados[estado]),
        el("span", { class: "contador" }, paginacion.total)), lista,
      !tareas.length && el("p", { class: "kanban-vacio" }, "Sin tareas en esta página"));
    return { col, lista, estado };
  });
  scroll.append(...columnas.map(({ col }) => col));
  const instancias = [];
  if (permiteArrastre) {
    for (const { lista } of columnas) instancias.push(Sortable.create(lista, {
      group: "proyecto-" + proyecto.id, draggable: ".tarjeta-kanban", handle: ".asa-kanban",
      ghostClass: "tarjeta-fantasma", chosenClass: "tarjeta-elegida", sort: gestiona, forceFallback: true,
      fallbackTolerance: 4, animation: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 120,
      onEnd: async ({ from, to, item, oldIndex, newIndex }) => {
        if (from === to && oldIndex === newIndex) return;
        const tarjeta = tarjetas.get(item.dataset.tarea);
        const restaurar = () => {
          item.remove();
          from.insertBefore(item, from.children[oldIndex] ?? null);
        };
        const pendientes = tarjeta.dependencias?.pendientes ?? 0;
        if (pendientes && to.dataset.estado !== "pendiente") {
          restaurar();
          avisar(motivoBloqueo(pendientes), "error");
          return;
        }
        instancias.forEach((s) => s.option("disabled", true));
        try {
          await moverTarea(tarjeta, to.dataset.estado, gestiona ? newIndex + 1 : undefined);
          if (!ctx.signal.aborted) { avisar("Movimiento guardado."); ctx.recargar(); }
        } catch (error) {
          if (ctx.signal.aborted) return;
          restaurar();
          instancias.forEach((s) => s.option("disabled", false));
          avisar(error.codigo === "VERSION_DESACTUALIZADA" ? "La tarea cambió. Se restauró su posición. Actualiza el tablero para continuar." : error.message, "error");
        }
      },
    }));
    ctx.limpiar(() => instancias.forEach((s) => s.destroy()));
  }
  return el("div", { class: "pagina" }, encabezadoProyecto(ctx, proyecto, "Tablero Kanban", [
    boton("Actualizar tablero", ctx.recargar, { simbolo: "arrow-clockwise" }),
    editable && boton("Crear tarea", () => abrirTarea(ctx, base, null, integrantes), { clase: "btn btn-primary", simbolo: "plus-lg" }),
  ]),
  el("div", { class: "tablero-accesos", "aria-label": "Ir a columna" }, columnas.map(({ col, estado }) =>
    boton(estados[estado], () => { scroll.scrollLeft = col.offsetLeft - scroll.offsetLeft; scroll.focus({ preventScroll: true }); }))),
  maxPaginas > 1 && vacio("Tablero paginado", "Usa el botón Cambiar estado de cada tarjeta para moverla indicando su posición."),
  scroll,
  maxPaginas > 1 && el("div", { class: "paginacion" }, "Página " + pagina + " de " + maxPaginas,
    el("div", { class: "acciones" }, boton("Anterior", () => ctx.ir(ctx.ruta, { pagina: Number(pagina) - 1 }), { disabled: Number(pagina) <= 1 }),
      boton("Siguiente", () => ctx.ir(ctx.ruta, { pagina: Number(pagina) + 1 }), { disabled: Number(pagina) >= maxPaginas }))));
}

function tarjeta(ctx, tarea, nombres, arrastrar, activa, gestiona) {
  const responsable = nombreResponsable(tarea, nombres);
  const lista = tarea.resumenSubtareas;
  const pendientes = tarea.dependencias?.pendientes ?? 0;
  const predecesoras = tarea.dependencias?.predecesoras.filter((fila) => fila.estado !== "finalizado") ?? [];
  return el("li", { class: "tarjeta-kanban", "data-tarea": tarea.id },
    el("div", { class: "tarjeta-superior" }, prioridadTarea(tarea.prioridad),
      arrastrar && el("span", { class: "asa-kanban", title: "Arrastrar tarjeta" }, icono("grip-vertical"))),
    enlace(rutaTarea(tarea.proyectoId, tarea.id), tarea.titulo, "tarjeta-titulo"),
    el("div", { class: "tarjeta-meta" }, el("span", { class: "persona" },
      el("span", { class: "avatar avatar-mini", "aria-hidden": "true" }, tarea.responsableId ? iniciales(responsable) : icono("person")),
      responsable), fechaTarea(tarea)),
    lista?.total > 0 && el("span", { class: "kanban-subtareas" }, icono("list-check"),
      `${lista.completadas}/${lista.total} subtareas completadas`),
    tarea.totalAdjuntos > 0 && el("span", { class: "kanban-adjuntos" }, icono("paperclip"),
      `${tarea.totalAdjuntos} ${tarea.totalAdjuntos === 1 ? "adjunto" : "adjuntos"}`),
    pendientes > 0 && el("div", { class: "kanban-dependencias" },
      el("div", {}, etiqueta("Bloqueada", "urgente", "lock")), el("p", {}, motivoBloqueo(pendientes)),
      predecesoras.length > 0 && el("ul", {}, predecesoras.map((fila) => el("li", {}, enlace(rutaTarea(tarea.proyectoId, fila.id), fila.titulo))))),
    activa && boton("Cambiar estado", () => dialogoEstado(ctx, tarea, gestiona), {
      clase: "btn btn-sm btn-outline-light mover-boton", simbolo: "arrow-left-right", disabled: pendientes > 0 && !gestiona,
    }));
}
