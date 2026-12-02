import { Router } from "express";
import { crearControladorAuth } from "../controllers/auth.js";
import { requerirSesion } from "../middlewares/autorizacion.js";
import { validarCambioClave, validarLogin } from "../validators/usuarios.js";

export function rutasAuth(auth, limites) {
  const router = Router();
  const controlador = crearControladorAuth(auth);
  const sesion = requerirSesion(auth);

  router.post("/login", limites.loginIp, validarLogin, limites.loginCuenta, controlador.iniciar);
  router.get("/me", sesion, controlador.perfil);
  router.post("/logout", sesion, controlador.cerrar);
  router.patch("/contrasena", sesion, validarCambioClave, controlador.cambiarClave);
  return router;
}
