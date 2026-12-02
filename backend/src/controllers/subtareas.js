import * as subtareas from "../services/subtareas.js";
import { responder } from "../utils/http.js";

export function controladorSubtareas(pool) {
  const cambiar = (operacion) => async (req, res) => {
    const { params, body, query } = req.entrada;
    const baja = operacion === "eliminar";
    const fila = await subtareas.cambiar(pool, req.actor, params, baja ? query : body, operacion);
    return baja ? res.status(204).end() : responder(res, fila);
  };

  return {
    consultar: async (req, res) => responder(res, await subtareas.consultar(pool, req.actor, req.entrada.params)),
    alta: async (req, res) => {
      const { params, body } = req.entrada;
      const fila = await subtareas.alta(pool, req.actor, params, body);
      const ruta = `/api/v1/proyectos/${params.proyectoId}/tareas/${params.tareaId}/subtareas/${fila.id}`;
      return responder(res.location(ruta), fila, 201);
    },
    editar: cambiar("editar"), cumplimiento: cambiar("cumplimiento"), ordenar: cambiar("ordenar"), baja: cambiar("eliminar"),
  };
}
