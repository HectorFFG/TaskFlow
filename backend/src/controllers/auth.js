import { responder } from "../utils/http.js";

export function crearControladorAuth(auth) {
  return {
    iniciar: async (req, res) => responder(res, await auth.iniciar(req.entrada.body)),
    perfil: (req, res) => responder(res, req.actor.usuario),
    cerrar: async (req, res) => {
      await auth.cerrar(req.actor);
      return res.status(204).end();
    },
    cambiarClave: async (req, res) => {
      await auth.cambiarClave(req.actor, req.entrada.body);
      return res.status(204).end();
    },
  };
}
