import { Router } from "express";
import { controladorAdjuntos } from "../controllers/adjuntos.js";
import { requerirSesion } from "../middlewares/autorizacion.js";
import { cargaMultipart } from "../middlewares/multipart.js";
import { servicioAdjuntos, verificarTarea } from "../services/adjuntos.js";
import { tareaAdjuntos, unAdjunto } from "../validators/adjuntos.js";

export function rutasAdjuntos(pool, auth, almacen, config, registrar) {
  const router = Router();
  const c = controladorAdjuntos(servicioAdjuntos(pool, almacen, config, registrar));
  const sesion = requerirSesion(auth);
  const multipart = cargaMultipart(config);
  const base = "/proyectos/:proyectoId/tareas/:tareaId/adjuntos";
  const uno = base + "/:adjuntoId";
  const autorizado = async (req, _res, next) => {
    await verificarTarea(pool, req.actor, req.entrada.params, true);
    next();
  };

  router.get(base, sesion, tareaAdjuntos, c.consultar);
  router.post(base, sesion, tareaAdjuntos, autorizado, multipart(c.cargar));
  router.get(uno, sesion, unAdjunto, c.consultar);
  router.get(uno + "/descarga", sesion, unAdjunto, c.descargar);
  router.get(uno + "/vista", sesion, unAdjunto, c.vista);
  router.delete(uno, sesion, unAdjunto, c.eliminar);
  return router;
}
