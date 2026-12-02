import { Router } from "express";
import { controladorEstadisticas } from "../controllers/estadisticas.js";
import { requerirSesion } from "../middlewares/autorizacion.js";
import { validarEstadisticas } from "../validators/estadisticas.js";

export function rutasEstadisticas(pool, auth) {
  const router = Router();
  const c = controladorEstadisticas(pool);
  const sesion = requerirSesion(auth);
  for (const prefijo of ["", "/proyectos/:proyectoId"]) {
    const anidada = Boolean(prefijo);
    router.get(prefijo + "/dashboard", sesion, validarEstadisticas({ anidada }), c.dashboard);
    router.get(prefijo + "/reportes/:tipo.:formato", sesion, validarEstadisticas({ anidada, reporte: true, descarga: true }), c.descarga);
    router.get(prefijo + "/reportes/:tipo", sesion, validarEstadisticas({ anidada, reporte: true }), c.vistaPrevia);
  }
  return router;
}
