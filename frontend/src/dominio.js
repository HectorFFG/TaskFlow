import { etiqueta } from "./componentes/dom.js";
import { opcion } from "./componentes/formularios.js";

export const roles = { administrador: "Administrador", lider: "Líder", colaborador: "Colaborador" };
export const estados = { pendiente: "Pendiente", en_proceso: "En proceso", finalizado: "Finalizado" };
export const prioridades = { baja: "Baja", media: "Media", alta: "Alta", urgente: "Urgente" };
export const rolAdmin = (usuario) => usuario.rol === "administrador";
export const dirige = (usuario, proyecto) => rolAdmin(usuario) || (usuario.rol === "lider" && usuario.id === proyecto.liderId);
export const editable = (usuario, proyecto) => dirige(usuario, proyecto) && proyecto.estado === "activo";
export const rutaProyecto = (id) => "/proyectos/" + id;
export const rutaTarea = (proyectoId, tareaId) => rutaProyecto(proyectoId) + "/tareas/" + tareaId;
export const rutaEquipo = (proyectoId, equipoId) => rutaProyecto(proyectoId) + "/equipos/" + equipoId;
export const opciones = (mapa) => Object.entries(mapa).map(([id, nombre]) => opcion(id, nombre));
export const opcionesPersonas = (personas) => personas.map((p) => opcion(p.usuarioId ?? p.id, p.nombre));
export const directorio = (personas) => new Map(personas.map((p) => [p.usuarioId ?? p.id, p.nombre]));

const iconosEstado = { pendiente: "circle", en_proceso: "circle-half", finalizado: "check-circle" };
export const estadoTarea = (estado) => etiqueta(estados[estado] ?? estado, estado, iconosEstado[estado]);
export const prioridadTarea = (prioridad) => etiqueta(prioridades[prioridad] ?? prioridad, prioridad);
export const estadoProyecto = (estado) => etiqueta(estado === "activo" ? "Activo" : "Archivado",
  estado === "activo" ? "finalizado" : "neutra");

export const accionesBitacora = {
  crear_proyecto: "Proyecto creado", editar_proyecto: "Proyecto actualizado", crear_tarea: "Tarea creada",
  archivar_proyecto: "Proyecto archivado", restaurar_proyecto: "Proyecto restaurado", activar_usuario: "Usuario activado",
  desactivar_usuario: "Usuario desactivado", editar_usuario: "Usuario actualizado", cambiar_rol: "Rol actualizado",
  estado_tarea: "Estado de tarea actualizado", editar_tarea: "Tarea actualizada", ordenar_tarea: "Tarjetas reordenadas",
  crear_comentario: "Comentario publicado", editar_comentario: "Comentario editado", crear: "Creación",
  editar: "Edición", estado: "Cambio de estado", ordenar: "Cambio de posición", restaurar: "Restauración",
  archivar: "Archivado", eliminar: "Baja", login: "Inicio de sesión",
  exportar_reporte: "Reporte exportado",
  crear_subtarea: "Subtarea creada", editar_subtarea: "Subtarea actualizada", completar_subtarea: "Subtarea completada",
  reabrir_subtarea: "Subtarea reabierta", eliminar_subtarea: "Subtarea eliminada", ordenar_subtarea: "Subtarea reordenada",
  cargar_adjunto: "Adjunto cargado", retirar_adjunto: "Adjunto eliminado", descargar_adjunto: "Descarga de adjunto autorizada",
  crear_dependencia: "Dependencia creada", eliminar_dependencia: "Dependencia retirada",
  bloquear_tarea_dependencia: "Tarea bloqueada por dependencia", desbloquear_tarea_dependencia: "Tarea desbloqueada",
};
export const accionLegible = (accion) => accionesBitacora[accion] ?? accion.replaceAll("_", " ");
