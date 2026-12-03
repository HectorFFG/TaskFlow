import { Router } from "express";
import { controladorTrabajo } from "../controllers/trabajo.js";
import { controladorSubtareas } from "../controllers/subtareas.js";
import { controladorDependencias } from "../controllers/dependencias.js";
import { autorizarEquipo, autorizarProyecto, autorizarRoles, requerirSesion } from "../middlewares/autorizacion.js";
import { reglas as v } from "../validators/trabajo.js";

export function rutasTrabajo(pool, auth) {
  const router = Router();
  const c = controladorTrabajo(pool);
  const s = controladorSubtareas(pool);
  const d = controladorDependencias(pool);
  const sesion = requerirSesion(auth);
  const admin = autorizarRoles("administrador");
  const leer = autorizarProyecto(pool);
  const dirigir = autorizarProyecto(pool, { dirigir: true });
  const gestionar = autorizarProyecto(pool, { dirigir: true, escribir: true });
  const escribir = autorizarProyecto(pool, { escribir: true });
  const leerEquipo = autorizarEquipo(pool);
  const gestionarEquipo = autorizarEquipo(pool, { dirigir: true, escribir: true });
  const p = "/proyectos/:proyectoId";
  const e = p + "/equipos/:equipoId";
  const t = p + "/tareas/:tareaId";
  const comentario = t + "/comentarios/:comentarioId";
  const listaSubtareas = t + "/subtareas";
  const subtarea = listaSubtareas + "/:subtareaId";

  router.get("/proyectos", sesion, v.listaProyectos, c.proyectos);
  router.post("/proyectos", sesion, admin, v.altaProyecto, c.altaProyecto);
  router.get(p, sesion, v.proyecto, leer, c.proyecto);
  router.patch(p, sesion, v.editarProyecto, gestionar, c.editarProyecto);
  router.delete(p, sesion, admin, v.bajaProyecto, dirigir, c.bajaProyecto);
  router.patch(p + "/direccion", sesion, admin, v.direccion, gestionar, c.direccion);
  router.patch(p + "/archivo", sesion, v.archivoProyecto, dirigir, c.archivoProyecto);
  router.get(p + "/avance", sesion, v.proyecto, leer, c.avance);

  router.get(p + "/integrantes", sesion, v.miembrosProyecto, leer, c.miembros);
  router.get(p + "/candidatos", sesion, v.candidatosProyecto, gestionar, c.candidatos);
  router.post(p + "/integrantes", sesion, v.incorporarProyecto, gestionar, c.incorporar);
  router.get(p + "/integrantes/:usuarioId", sesion, v.integranteProyecto, leer, c.miembro);
  router.delete(p + "/integrantes/:usuarioId", sesion, v.integranteProyecto, gestionar, c.retirar);
  router.get(p + "/equipos", sesion, v.listaEquipos, leer, c.equipos);
  router.post(p + "/equipos", sesion, v.altaEquipo, gestionar, c.altaEquipo);
  router.get(e, sesion, v.equipo, leerEquipo, c.equipo);
  router.patch(e, sesion, v.editarEquipo, gestionarEquipo, c.editarEquipo);
  router.delete(e, sesion, v.equipo, gestionarEquipo, c.bajaEquipo);
  router.get(e + "/integrantes", sesion, v.miembrosEquipo, leerEquipo, c.miembros);
  router.post(e + "/integrantes", sesion, v.incorporarEquipo, gestionarEquipo, c.incorporar);
  router.get(e + "/integrantes/:usuarioId", sesion, v.integranteEquipo, leerEquipo, c.miembro);
  router.delete(e + "/integrantes/:usuarioId", sesion, v.integranteEquipo, gestionarEquipo, c.retirar);

  router.get("/tareas/mias", sesion, v.misTareas, c.misTareas);
  router.get("/tareas/calendario", sesion, v.calendario, c.calendario);
  router.get("/tareas/proximas-entregas", sesion, v.proximasEntregas, c.proximasEntregas);
  router.get(p + "/tareas", sesion, v.listaTareas, leer, c.tareas);
  router.get(p + "/tareas/calendario", sesion, v.calendarioProyecto, leer, c.calendario);
  router.get(p + "/kanban", sesion, v.tablero, c.tablero);
  router.post(p + "/tareas", sesion, v.altaTarea, gestionar, c.altaTarea);
  router.get(t, sesion, v.tarea, leer, c.tarea);
  router.patch(t, sesion, v.editarTarea, gestionar, c.editarTarea);
  router.patch(t + "/estado", sesion, v.moverTarea, escribir, c.estadoTarea);
  router.patch(t + "/archivo", sesion, v.archivoTarea, gestionar, c.archivoTarea);
  router.delete(t, sesion, v.bajaTarea, gestionar, c.bajaTarea);
  router.get(t + "/historial", sesion, v.historial, dirigir, c.historial);

  router.get(t + "/dependencias", sesion, v.tarea, d.consultar);
  router.post(t + "/dependencias", sesion, v.altaDependencia, gestionar, d.alta);
  router.delete(t + "/dependencias/:dependenciaId", sesion, v.dependencia, gestionar, d.baja);

  router.get(listaSubtareas, sesion, v.tarea, s.consultar);
  router.post(listaSubtareas, sesion, v.altaSubtarea, gestionar, s.alta);
  router.get(subtarea, sesion, v.subtarea, s.consultar);
  router.patch(subtarea, sesion, v.editarSubtarea, gestionar, s.editar);
  router.patch(subtarea + "/cumplimiento", sesion, v.cumplimientoSubtarea, escribir, s.cumplimiento);
  router.patch(subtarea + "/posicion", sesion, v.ordenSubtarea, gestionar, s.ordenar);
  router.delete(subtarea, sesion, v.bajaSubtarea, gestionar, s.baja);

  router.get(t + "/comentarios", sesion, v.listaComentarios, leer, c.comentarios);
  router.post(t + "/comentarios", sesion, v.altaComentario, escribir, c.altaComentario);
  router.get(comentario, sesion, v.comentario, leer, c.comentario);
  router.patch(comentario, sesion, v.editarComentario, escribir, c.editarComentario);
  router.delete(comentario, sesion, v.bajaComentario, escribir, c.bajaComentario);
  router.get("/bitacora", sesion, admin, v.bitacora, c.bitacora);
  router.get(p + "/bitacora", sesion, v.bitacoraProyecto, dirigir, c.bitacora);
  router.get("/actividades/mias", sesion, v.misActividades, c.misActividades);
  router.get("/notificaciones", sesion, v.notificaciones, c.notificaciones);
  router.patch("/notificaciones/:notificacionId/lectura", sesion, v.notificacion, c.leerNotificacion);

  return router;
}
