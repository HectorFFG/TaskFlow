import * as proyectos from "../services/proyectos.js";
import * as equipos from "../services/equipos.js";
import * as tareas from "../services/tareas.js";
import * as comentarios from "../services/comentarios.js";
import * as actividades from "../services/actividades.js";
import { responder } from "../utils/http.js";

function rutaProyecto(id) {
  return "/api/v1/proyectos/" + id;
}

export function controladorTrabajo(pool) {
  const cambiarProyecto = (accion, sinCuerpo = false) => async (req, res) => {
    const fila = await proyectos.cambiarProyecto(pool, req.actor, req.entrada.params.proyectoId, accion,
      sinCuerpo ? req.entrada.query : req.entrada.body);
    return sinCuerpo ? res.status(204).end() : responder(res, fila);
  };

  const guardarEquipo = (crear) => async (req, res) => {
    const { proyectoId, equipoId } = req.entrada.params;
    const equipo = await equipos.guardarEquipo(pool, req.actor, proyectoId, equipoId, req.entrada.body);
    if (crear) res.location(rutaProyecto(proyectoId) + "/equipos/" + equipo.id);
    return responder(res, equipo, crear ? 201 : 200);
  };

  return {
    proyectos: async (req, res) => res.json(await proyectos.listarProyectos(pool, req.actor.id, req.entrada.query)),
    proyecto: async (req, res) => responder(res, await proyectos.detalleProyecto(pool, req.entrada.params.proyectoId)),
    altaProyecto: async (req, res) => {
      const fila = await proyectos.altaProyecto(pool, req.actor, req.entrada.body);
      return responder(res.location(rutaProyecto(fila.id)), fila, 201);
    },
    editarProyecto: cambiarProyecto("editar"),
    direccion: cambiarProyecto("direccion"),
    archivoProyecto: cambiarProyecto("archivo"),
    bajaProyecto: cambiarProyecto("eliminar", true),
    avance: async (req, res) => responder(res, await proyectos.avanceProyecto(pool, req.entrada.params.proyectoId)),

    equipos: async (req, res) => res.json(await equipos.listarEquipos(
      pool, req.entrada.params.proyectoId, req.actor.id, tareas.gestiona(req.ambito), req.entrada.query,
    )),
    equipo: async (req, res) => {
      const { proyectoId, equipoId } = req.entrada.params;
      return responder(res, await equipos.detalleEquipo(pool, proyectoId, equipoId));
    },
    altaEquipo: guardarEquipo(true),
    editarEquipo: guardarEquipo(false),
    bajaEquipo: async (req, res) => {
      const { proyectoId, equipoId } = req.entrada.params;
      await equipos.bajaEquipo(pool, req.actor, proyectoId, equipoId);
      return res.status(204).end();
    },
    miembros: async (req, res) => {
      const { proyectoId, equipoId = null } = req.entrada.params;
      return res.json(await equipos.listarMiembros(pool, proyectoId, equipoId, req.entrada.query));
    },
    candidatos: async (req, res) => res.json(await equipos.listarCandidatos(
      pool, req.entrada.params.proyectoId, req.actor.id, req.entrada.query,
    )),
    miembro: async (req, res) => {
      const { proyectoId, equipoId = null, usuarioId } = req.entrada.params;
      return responder(res, await equipos.detalleMiembro(pool, proyectoId, equipoId, usuarioId));
    },
    incorporar: async (req, res) => {
      const { proyectoId, equipoId = null } = req.entrada.params;
      const { usuarioId } = req.entrada.body;
      const fila = await equipos.incorporarMiembro(pool, req.actor, proyectoId, equipoId, usuarioId);
      const ruta = rutaProyecto(proyectoId) + (equipoId ? "/equipos/" + equipoId : "");
      return responder(res.location(ruta + "/integrantes/" + usuarioId), fila, 201);
    },
    retirar: async (req, res) => {
      const { proyectoId, equipoId = null, usuarioId } = req.entrada.params;
      await equipos.retirarMiembro(pool, req.actor, proyectoId, equipoId, usuarioId);
      return res.status(204).end();
    },

    tareas: async (req, res) => res.json(await tareas.listaTareas(pool, req.actor,
      req.entrada.params.proyectoId, req.ambito, req.entrada.query)),
    misTareas: async (req, res) => res.json(await tareas.listaTareas(pool, req.actor, null, null, req.entrada.query)),
    calendario: async (req, res) => res.json(await tareas.calendario(pool, req.actor,
      req.entrada.params.proyectoId ?? null, req.ambito, req.entrada.query)),
    proximasEntregas: async (req, res) => res.json(await tareas.proximasEntregas(pool, req.actor, req.entrada.query)),
    tablero: async (req, res) => responder(res, await tareas.tablero(pool, req.actor,
      req.entrada.params.proyectoId, req.entrada.query)),
    altaTarea: async (req, res) => {
      const fila = await tareas.altaTarea(pool, req.actor, req.entrada.params.proyectoId, req.entrada.body);
      return responder(res.location(rutaProyecto(fila.proyectoId) + "/tareas/" + fila.id), fila, 201);
    },
    tarea: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return responder(res, await tareas.detalleTarea(pool, req.actor, proyectoId, tareaId, req.ambito));
    },
    editarTarea: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return responder(res, await tareas.editarTarea(pool, req.actor, proyectoId, tareaId, req.entrada.body));
    },
    estadoTarea: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return responder(res, await tareas.moverTarea(pool, req.actor, proyectoId, tareaId, req.entrada.body));
    },
    archivoTarea: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return responder(res, await tareas.cambiarArchivoTarea(pool, req.actor, proyectoId, tareaId, req.entrada.body));
    },
    bajaTarea: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      await tareas.bajaTarea(pool, req.actor, proyectoId, tareaId, req.entrada.query.version);
      return res.status(204).end();
    },
    historial: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return res.json(await tareas.leerHistorial(pool, req.actor, proyectoId, tareaId, req.ambito, req.entrada.query));
    },

    comentarios: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      return res.json(await comentarios.consultarComentarios(pool, req.actor, proyectoId, tareaId, req.ambito, req.entrada.query));
    },
    comentario: async (req, res) => {
      const { proyectoId, tareaId, comentarioId } = req.entrada.params;
      return responder(res, await comentarios.detalleComentario(pool, req.actor, proyectoId, tareaId, comentarioId, req.ambito));
    },
    altaComentario: async (req, res) => {
      const { proyectoId, tareaId } = req.entrada.params;
      const fila = await comentarios.guardarComentario(pool, req.actor, proyectoId, tareaId, null, req.entrada.body);
      return responder(res.location(rutaProyecto(proyectoId) + "/tareas/" + tareaId + "/comentarios/" + fila.id), fila, 201);
    },
    editarComentario: async (req, res) => {
      const { proyectoId, tareaId, comentarioId } = req.entrada.params;
      return responder(res, await comentarios.guardarComentario(pool, req.actor, proyectoId, tareaId, comentarioId, req.entrada.body));
    },
    bajaComentario: async (req, res) => {
      const { proyectoId, tareaId, comentarioId } = req.entrada.params;
      await comentarios.guardarComentario(pool, req.actor, proyectoId, tareaId, comentarioId, {
        eliminar: true, motivo: req.entrada.query.motivo,
      });
      return res.status(204).end();
    },

    bitacora: async (req, res) => res.json(await actividades.consultarBitacora(pool,
      req.entrada.params.proyectoId ?? req.entrada.query.proyectoId ?? null, req.entrada.query)),
    misActividades: async (req, res) => res.json(await actividades.misActividades(pool, req.actor, req.entrada.query)),
    notificaciones: async (req, res) => res.json(await actividades.misNotificaciones(pool, req.actor, req.entrada.query)),
    leerNotificacion: async (req, res) => responder(res, await actividades.leerNotificacion(pool,
      req.actor, req.entrada.params.notificacionId)),
  };
}
