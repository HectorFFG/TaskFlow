import {
  altaUsuario, editarUsuario, cambiarRol, cambiarActivacion, consultarUsuario, listarRoles, listarUsuarios,
} from "../services/cuentas.js";
import { responder } from "../utils/http.js";

export function crearControladorUsuarios(pool) {
  return {
    roles: async (_req, res) => responder(res, await listarRoles(pool)),
    listar: async (req, res) => res.status(200).json(await listarUsuarios(pool, req.entrada.query)),
    detalle: async (req, res) => responder(res, await consultarUsuario(pool, req.entrada.params.usuarioId)),
    alta: async (req, res) => {
      const usuario = await altaUsuario(pool, req.actor, req.entrada.body);
      return responder(res.location(`/api/v1/usuarios/${usuario.id}`), usuario, 201);
    },
    editar: async (req, res) =>
      responder(res, await editarUsuario(pool, req.actor, req.entrada.params.usuarioId, req.entrada.body)),
    rol: async (req, res) =>
      responder(res, await cambiarRol(pool, req.actor, req.entrada.params.usuarioId, req.entrada.body.rol)),
    activacion: async (req, res) =>
      responder(res, await cambiarActivacion(pool, req.actor, req.entrada.params.usuarioId, req.entrada.body.activo,
        req.entrada.body.activo ? "activar_usuario" : "desactivar_usuario")),
    eliminar: async (req, res) => {
      await cambiarActivacion(pool, req.actor, req.entrada.params.usuarioId, false, "eliminar_usuario");
      return res.status(204).end();
    },
  };
}
