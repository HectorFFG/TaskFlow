import { Router } from "express";
import { crearControladorUsuarios } from "../controllers/usuarios.js";
import { autorizarRoles, requerirSesion } from "../middlewares/autorizacion.js";
import {
  validarActivacion, validarAlta, validarEdicion, validarId, validarLista, validarRol,
} from "../validators/usuarios.js";

export function rutasUsuarios(pool, auth) {
  const router = Router();
  const controlador = crearControladorUsuarios(pool);
  const sesion = requerirSesion(auth);
  const admin = autorizarRoles("administrador");

  router.get("/roles", sesion, admin, controlador.roles);
  router.route("/usuarios")
    .get(sesion, admin, validarLista, controlador.listar)
    .post(sesion, admin, validarAlta, controlador.alta);
  router.route("/usuarios/:usuarioId")
    .get(sesion, admin, validarId, controlador.detalle)
    .patch(sesion, admin, validarEdicion, controlador.editar)
    .delete(sesion, admin, validarId, controlador.eliminar);
  router.patch("/usuarios/:usuarioId/rol", sesion, admin, validarRol, controlador.rol);
  router.patch("/usuarios/:usuarioId/activacion", sesion, admin, validarActivacion, controlador.activacion);
  return router;
}
