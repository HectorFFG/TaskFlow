import "../estilos/subtareas.css";
import { api } from "../api/cliente.js";
import { avisar, boton, el, icono, instante, panel, vacio } from "../componentes/dom.js";
import { campo, dialogo, texto } from "../componentes/formularios.js";

const formatoProgreso = new Intl.NumberFormat("es-HN", { maximumFractionDigits: 2 });

function formulario(ctx, ruta, fila) {
  dialogo({
    titulo: fila ? "Editar subtarea" : "Crear subtarea",
    campos: [campo("titulo", "Título", { valor: fila?.titulo, required: true, maxlength: 120 }),
      campo("descripcion", "Descripción", { valor: fila?.descripcion, tipo: "textarea", maxlength: 2000 })],
    accion: fila ? "Guardar cambios" : "Crear subtarea",
    enviar: ({ titulo, descripcion }) => api(fila ? ruta + "/" + fila.id : ruta, {
      method: fila ? "PATCH" : "POST",
      datos: { titulo, descripcion: texto(descripcion), ...(fila && { version: fila.version }) },
    }),
    alCompletar: () => { avisar(fila ? "Subtarea actualizada." : "Subtarea creada."); ctx.recargar(); },
  });
}

function eliminar(ctx, ruta, fila) {
  dialogo({
    titulo: "Eliminar subtarea", descripcion: `«${fila.titulo}» saldrá de la lista y su historial se conservará.`,
    peligro: true, accion: "Eliminar subtarea",
    enviar: () => api(ruta, { method: "DELETE", filtros: { version: fila.version } }),
    alCompletar: () => { avisar("Subtarea eliminada."); ctx.recargar(); },
  });
}

function orden(fila, desplazamiento, total, cambiar) {
  const subir = desplazamiento < 0;
  const posicion = fila.posicion + desplazamiento;
  return boton(subir ? "Subir" : "Bajar", () => cambiar("/posicion", { posicion }, "Orden guardado."), {
    clase: "btn btn-sm btn-outline-light", simbolo: subir ? "arrow-up" : "arrow-down", disabled: posicion < 1 || posicion > total,
  });
}

export function listaSubtareas(ctx, rutaTarea, tarea, datos, { activa, gestiona }) {
  const ruta = rutaTarea + "/subtareas";
  const { subtareas, total, completadas, porcentaje } = datos;
  const puedeGestionar = activa && gestiona;
  const mensaje = el("p", { class: "subtareas-mensaje", role: "status", hidden: true });
  const error = el("div", { class: "alert alert-danger", role: "alert", hidden: true });
  const crear = puedeGestionar && boton("Crear subtarea", () => formulario(ctx, ruta), { clase: "btn btn-primary", simbolo: "plus-lg" });
  const lista = el("ol", { class: "subtareas-lista", "aria-label": "Lista de subtareas", role: "list" });
  let guardando = false;

  async function guardar(url, datos, aviso) {
    if (guardando) return;
    guardando = true;
    const controles = [...lista.querySelectorAll(":is(button,input):enabled"), ...(crear ? [crear] : [])];
    for (const control of controles) control.disabled = true;
    lista.setAttribute("aria-busy", "true");
    error.hidden = true;
    mensaje.hidden = false;
    mensaje.textContent = "Guardando cambio…";
    try {
      await api(url, { method: "PATCH", datos });
      if (!ctx.signal.aborted) { avisar(aviso); ctx.recargar(); }
      return true;
    } catch (fallo) {
      if (ctx.signal.aborted) return false;
      error.replaceChildren(fallo.message);
      if (fallo.estado === 409) error.append(" ", boton("Actualizar subtareas", ctx.recargar, { clase: "btn btn-sm btn-link" }));
      error.hidden = false;
      return false;
    } finally {
      guardando = false;
      for (const control of controles) control.disabled = false;
      lista.removeAttribute("aria-busy");
      mensaje.hidden = true;
    }
  }

  lista.append(...subtareas.map((fila) => {
    const url = ruta + "/" + fila.id;
    const cambiar = (sufijo, cuerpo, aviso) => guardar(url + sufijo, { ...cuerpo, version: fila.version }, aviso);
    const id = "subtarea-" + fila.id;
    const casilla = el("input", { id, class: "form-check-input", type: "checkbox", checked: fila.completada,
      disabled: !activa, onchange: async (evento) => {
        const control = evento.currentTarget;
        const completada = control.checked;
        const guardado = await cambiar("/cumplimiento", { completada }, completada ? "Subtarea completada." : "Subtarea reabierta.");
        if (!guardado) control.checked = fila.completada;
      } });
    return el("li", { class: "subtareas-fila", "aria-labelledby": id + "-titulo" },
      casilla, el("div", { class: "subtareas-contenido" },
        el("label", { for: id, id: id + "-titulo" }, fila.titulo),
        fila.descripcion && el("p", { class: "texto-libre" }, fila.descripcion),
        el("small", {}, "Creada por ", fila.creadaPor.nombre, " · ", instante(fila.creadaEn)),
        fila.completadaPor && el("small", {}, "Completada por ", fila.completadaPor.nombre, " · ", instante(fila.completadaEn))),
      puedeGestionar && el("div", { class: "acciones subtareas-acciones", role: "group", "aria-label": "Gestionar " + fila.titulo },
        orden(fila, -1, total, cambiar), orden(fila, 1, total, cambiar),
        boton("Editar", () => formulario(ctx, ruta, fila), { clase: "btn btn-sm btn-outline-light", simbolo: "pencil" }),
        boton("Eliminar", () => eliminar(ctx, url, fila), { clase: "btn btn-sm btn-outline-light", simbolo: "trash" })));
  }));

  return panel("Subtareas", el("div", { class: "subtareas" },
    el("div", { class: "subtareas-progreso" },
      el("span", {}, `${completadas} de ${total} completadas`),
      el("strong", {}, formatoProgreso.format(porcentaje) + " %"),
      el("progress", { max: "100", value: porcentaje, "aria-label": "Cumplimiento de subtareas" })),
    tarea.estado === "finalizado" && total > completadas && el("p", { class: "subtareas-advertencia" },
      icono("exclamation-triangle"), "La tarea principal está finalizada y todavía tiene subtareas pendientes."),
    mensaje, error, total ? lista : vacio("Sin subtareas", puedeGestionar ? "Crea una subtarea para empezar la lista." : null, "list-check")), crear);
}
