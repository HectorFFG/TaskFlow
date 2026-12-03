import { api, todos } from "../api/cliente.js";
import { avisar, boton, el, enlace, etiqueta, fecha, instante, paginar, panel, tabla, vacio } from "../componentes/dom.js";
import { campo, dialogo, filtros, opcion, texto } from "../componentes/formularios.js";
import {
  accionLegible, directorio, estados, estadoTarea, opciones, opcionesPersonas, prioridades, prioridadTarea, rutaTarea,
} from "../dominio.js";
import { contextoProyecto, encabezadoProyecto } from "./proyectos.js";
import { listaSubtareas } from "./subtareas.js";
import { listaAdjuntos } from "./adjuntos.js";
import { listaDependencias, motivoBloqueo } from "./dependencias.js";

export const nombreResponsable = (tarea, personas) => tarea.responsableId
  ? personas.get(tarea.responsableId) ?? "Integrante no disponible" : "Sin responsable";

export function fechaTarea(tarea) {
  return el("span", { class: tarea.vencida ? "plazo-vencido" : "plazo" }, fecha(tarea.fechaVencimiento),
    tarea.vencida && etiqueta("Vencida", "urgente", "exclamation-circle"));
}

const rotulosCambios = {
  estado: "Estado", prioridad: "Prioridad", responsableId: "Responsable", fechaInicio: "Inicio",
  fechaVencimiento: "Vencimiento", posicion: "Posición", archivada: "Archivada", finalizadaEn: "Finalización",
};

function detalleCambio(cambios, nombres) {
  const presentar = (campo, valor) => {
    if (campo === "responsableId") return valor ? nombres.get(valor) ?? "Cuenta del proyecto" : "Sin responsable";
    if (campo === "fechaInicio" || campo === "fechaVencimiento") return fecha(valor);
    if (campo === "finalizadaEn") return instante(valor);
    if (campo === "prioridad") return prioridades[valor] ?? "—";
    if (campo === "estado") return estados[valor] ?? "—";
    if (typeof valor === "boolean") return valor ? "Sí" : "No";
    return valor ?? "—";
  };
  return Object.entries(cambios ?? {}).filter(([campo]) => rotulosCambios[campo] && campo !== "estado").map(([campo, cambio]) => {
    const valor = cambio && typeof cambio === "object"
      ? presentar(campo, cambio.anterior) + " → " + presentar(campo, cambio.nuevo) : presentar(campo, cambio);
    return el("small", { class: "d-block texto-suave" }, rotulosCambios[campo] + " · " + valor);
  });
}

export function filtrosTareas(ctx, personas, { gestor = false, personal = false } = {}) {
  const q = ctx.filtros;
  return filtros([
    campo("buscar", "Buscar tarea", { tipo: "search", valor: q.buscar, maxlength: 100, placeholder: "Título o descripción" }),
    campo("estado", "Estado", { valor: q.estado, lista: [opcion("", "Todos"), ...opciones(estados)] }),
    campo("prioridad", "Prioridad", { valor: q.prioridad, lista: [opcion("", "Todas"), ...opciones(prioridades)] }),
    campo("vencimiento", "Vencimiento", { valor: q.vencimiento, lista: [opcion("", "Todos"), opcion("vencida", "Vencidas"), opcion("proxima", "Próximas")] }),
    gestor && !personal && campo("responsableId", "Responsable", {
      valor: q.responsableId, lista: [opcion("", "Todos"), ...opcionesPersonas(personas)],
    }),
    gestor && !personal && campo("archivada", "Archivo", {
      valor: q.archivada, lista: [opcion("", "Activas"), opcion("true", "Archivadas")],
    }),
  ], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta));
}

export async function abrirTarea(ctx, base, tarea, personas) {
  dialogo({
    titulo: tarea ? "Editar tarea" : "Crear tarea",
    campos: [
      campo("titulo", "Título", { valor: tarea?.titulo, maxlength: 120, required: true }),
      campo("descripcion", "Descripción", { valor: tarea?.descripcion, tipo: "textarea", maxlength: 2000 }),
      campo("responsableId", "Responsable", {
        valor: tarea?.responsableId ?? "", lista: [opcion("", "Sin responsable"), ...opcionesPersonas(personas)],
      }),
      campo("prioridad", "Prioridad", { valor: tarea?.prioridad ?? "media", lista: opciones(prioridades), required: true }),
      campo("fechaInicio", "Inicio", { tipo: "date", valor: tarea?.fechaInicio }),
      campo("fechaVencimiento", "Vencimiento", { tipo: "date", valor: tarea?.fechaVencimiento }),
    ],
    accion: tarea ? "Guardar cambios" : "Crear tarea",
    enviar: (datos) => api(tarea ? base + "/tareas/" + tarea.id : base + "/tareas", {
      method: tarea ? "PATCH" : "POST",
      datos: { ...datos, responsableId: texto(datos.responsableId), descripcion: texto(datos.descripcion),
        fechaInicio: texto(datos.fechaInicio), fechaVencimiento: texto(datos.fechaVencimiento),
        ...(tarea && { version: tarea.version }) },
    }),
    alCompletar: ({ datos }) => {
      avisar(tarea ? "Tarea actualizada." : "Tarea creada.");
      if (tarea) ctx.recargar();
      else ctx.ir(rutaTarea(datos.proyectoId, datos.id));
    },
  });
}

export function moverTarea(tarea, estado, posicion) {
  return api(rutaTarea(tarea.proyectoId, tarea.id) + "/estado", {
    method: "PATCH", datos: { estado, version: tarea.version, ...(posicion !== undefined && { posicion }) },
  });
}

export function dialogoEstado(ctx, tarea, gestor) {
  const pendientes = tarea.dependencias?.pendientes ?? 0;
  dialogo({
    titulo: "Cambiar estado de la tarea",
    descripcion: pendientes ? motivoBloqueo(pendientes) : tarea.titulo,
    campos: [
      campo("estado", "Estado de destino", { lista: opciones(pendientes ? { pendiente: estados.pendiente } : estados), valor: tarea.estado, required: true }),
      gestor && campo("posicion", "Posición en la columna", { tipo: "number", min: 1, step: 1,
        ayuda: "Opcional. Al cambiar de estado sin posición, la tarea se agrega al final." }),
    ],
    accion: "Mover tarea",
    enviar: ({ estado, posicion }) => moverTarea(tarea, estado, posicion ? Number(posicion) : undefined),
    alCompletar: () => { avisar("Estado de la tarea guardado."); ctx.recargar(); },
  });
}

export async function listaTareas(ctx) {
  const { base, proyecto, gestiona, editable } = await contextoProyecto(ctx);
  const [{ datos, paginacion }, integrantes] = await Promise.all([
    api(base + "/tareas", { filtros: { limite: 8, ...ctx.filtros }, signal: ctx.signal }),
    todos(base + "/integrantes", {}, ctx.signal),
  ]);
  const nombres = directorio(integrantes);
  return el("div", { class: "pagina" }, encabezadoProyecto(ctx, proyecto, "Tareas",
    editable && boton("Crear tarea", () => abrirTarea(ctx, base, null, integrantes), { clase: "btn btn-primary", simbolo: "plus-lg" })),
  panel(null, el("div", {}, filtrosTareas(ctx, integrantes, { gestor: gestiona }),
    tabla("Tareas", ["Tarea", "Responsable", "Estado", "Prioridad", "Vencimiento"], datos.map((t) => [
      enlace(rutaTarea(t.proyectoId, t.id), t.titulo), nombreResponsable(t, nombres),
      t.archivada ? etiqueta("Archivada") : estadoTarea(t.estado), prioridadTarea(t.prioridad), fechaTarea(t),
    ])), paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...ctx.filtros, pagina }))), null, "panel-tabla"));
}

function comentarioDialogo(ctx, ruta, comentario) {
  dialogo({
    titulo: comentario ? "Editar comentario" : "Añadir comentario",
    campos: [campo("texto", "Comentario", { valor: comentario?.texto, tipo: "textarea", required: true, maxlength: 2000 })],
    accion: comentario ? "Guardar cambios" : "Publicar comentario",
    enviar: (datos) => api(ruta + (comentario ? "/" + comentario.id : ""), { method: comentario ? "PATCH" : "POST", datos }),
    alCompletar: () => { avisar(comentario ? "Comentario actualizado." : "Comentario publicado."); ctx.recargar(); },
  });
}

function borrarComentario(ctx, ruta, comentario, moderacion) {
  dialogo({
    titulo: moderacion ? "Moderar comentario" : "Eliminar comentario",
    descripcion: "El comentario se retirará de la conversación.",
    peligro: true, accion: "Eliminar comentario",
    campos: moderacion ? [campo("motivo", "Motivo", { maxlength: 160, required: true })] : [],
    enviar: (datos) => api(ruta + "/" + comentario.id, { method: "DELETE", filtros: datos }),
    alCompletar: () => { avisar("Comentario retirado."); ctx.recargar(); },
  });
}

export async function detalleTarea(ctx) {
  const { base, proyecto, editable, gestiona } = await contextoProyecto(ctx);
  const ruta = rutaTarea(proyecto.id, ctx.ids[1]);
  const comentariosRuta = ruta + "/comentarios";
  const [resp, integrantes, comentarios, historial, subtareas, adjuntos, dependencias] = await Promise.all([
    api(ruta, { signal: ctx.signal }), todos(base + "/integrantes", {}, ctx.signal),
    api(comentariosRuta, { filtros: { pagina: ctx.filtros.comentarios, limite: 6 }, signal: ctx.signal }),
    gestiona && api(ruta + "/historial", { filtros: { pagina: ctx.filtros.historial, limite: 6 }, signal: ctx.signal }),
    api(ruta + "/subtareas", { signal: ctx.signal }),
    api(ruta + "/adjuntos", { signal: ctx.signal }),
    api(ruta + "/dependencias", { signal: ctx.signal }),
  ]);
  const tarea = { ...resp.datos, dependencias: dependencias.datos };
  const nombres = directorio(integrantes);
  const activa = !tarea.archivada && proyecto.estado === "activo";
  const archivar = () => dialogo({
    titulo: tarea.archivada ? "Restaurar tarea" : "Archivar tarea",
    descripcion: tarea.archivada ? "La tarea volverá al tablero." : "La tarea saldrá del tablero activo y del cálculo de avance.",
    accion: tarea.archivada ? "Restaurar" : "Archivar",
    enviar: () => api(ruta + "/archivo", { method: "PATCH", datos: { archivada: !tarea.archivada, version: tarea.version } }),
    alCompletar: () => { avisar(tarea.archivada ? "Tarea restaurada." : "Tarea archivada."); ctx.recargar(); },
  });
  const baja = () => dialogo({
    titulo: "Dar de baja la tarea", descripcion: "La tarea saldrá de las consultas ordinarias. Su historial se conserva.",
    peligro: true, accion: "Dar de baja",
    enviar: () => api(ruta, { method: "DELETE", filtros: { version: tarea.version } }),
    alCompletar: () => { avisar("Tarea dada de baja."); ctx.ir(base + "/tareas"); },
  });

  return el("div", { class: "pagina" },
    encabezadoProyecto(ctx, proyecto, tarea.titulo, [
      activa && boton("Cambiar estado", () => dialogoEstado(ctx, tarea, gestiona), {
        clase: "btn btn-primary", simbolo: "arrow-left-right", disabled: !gestiona && dependencias.datos.pendientes > 0,
      }),
      editable && activa && boton("Editar tarea", () => abrirTarea(ctx, base, tarea, integrantes), { simbolo: "pencil" }),
      editable && boton(tarea.archivada ? "Restaurar" : "Archivar", archivar, { simbolo: "archive" }),
      editable && boton("Dar de baja", baja, { simbolo: "trash" }),
    ]),
    el("div", { class: "reparto" }, panel("Descripción", el("p", { class: "texto-libre" }, tarea.descripcion || "Sin descripción.")),
      panel("Detalles", el("dl", { class: "detalle-datos" },
        el("dt", {}, "Estado"), el("dd", {}, estadoTarea(tarea.estado), tarea.archivada && etiqueta("Archivada")),
        el("dt", {}, "Prioridad"), el("dd", {}, prioridadTarea(tarea.prioridad)),
        el("dt", {}, "Responsable"), el("dd", {}, nombreResponsable(tarea, nombres)),
        el("dt", {}, "Inicio"), el("dd", {}, fecha(tarea.fechaInicio)),
        el("dt", {}, "Vencimiento"), el("dd", {}, fechaTarea(tarea)),
        el("dt", {}, "Finalización"), el("dd", {}, instante(tarea.finalizadaEn)),
      ))),
    listaDependencias(ctx, tarea, dependencias.datos, editable && activa),
    listaSubtareas(ctx, ruta, tarea, subtareas.datos, { activa, gestiona }),
    listaAdjuntos(ctx, ruta, adjuntos.datos, { activa, gestiona }),
    panel("Comentarios", el("div", {},
      comentarios.datos.length ? el("ol", { class: "eventos" }, comentarios.datos.map((c) => {
        const propio = c.autorId === ctx.usuario.id;
        return el("li", {},
          el("div", { class: "evento-linea" }, el("strong", {}, propio ? "Tú" : nombres.get(c.autorId) ?? "Cuenta del proyecto"),
            el("time", { datetime: c.creadoEn }, instante(c.creadoEn))),
          el("p", { class: "texto-libre" }, c.texto),
          activa && el("div", { class: "acciones" },
            propio && boton("Editar comentario", () => comentarioDialogo(ctx, comentariosRuta, c)),
            (propio || gestiona) && boton(propio ? "Eliminar comentario" : "Moderar comentario", () => borrarComentario(ctx, comentariosRuta, c, !propio))));
      })) : vacio("Sin comentarios", activa ? "Añade un comentario para iniciar la conversación." : null, "chat-left-text"),
      paginar(comentarios.paginacion, (pagina) => ctx.ir(ruta, { ...ctx.filtros, comentarios: pagina }))),
    activa && boton("Añadir comentario", () => comentarioDialogo(ctx, comentariosRuta), { clase: "btn btn-primary", simbolo: "chat-left-text" })),
    historial && panel("Historial de la tarea", el("div", {},
      tabla("Historial de la tarea", ["Cambio", "Responsable del cambio", "Fecha"], historial.datos.map((h) => [
        el("div", {}, accionLegible(h.accion), h.estadoNuevo && h.estadoAnterior && el("small", { class: "d-block texto-suave" },
          estados[h.estadoAnterior] + " → " + estados[h.estadoNuevo]), detalleCambio(h.cambios, nombres)),
        h.actorId === ctx.usuario.id ? "Tú" : nombres.get(h.actorId) ?? "Cuenta autorizada", instante(h.ocurridoEn),
      ])), paginar(historial.paginacion, (pagina) => ctx.ir(ruta, { ...ctx.filtros, historial: pagina }))), null, "panel-tabla"));
}
