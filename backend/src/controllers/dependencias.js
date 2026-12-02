import * as dependencias from "../services/dependencias.js";
import { responder } from "../utils/http.js";

export function controladorDependencias(pool) {
  return {
    consultar: async (req, res) => responder(res, await dependencias.consultar(pool, req.actor, req.entrada.params)),
    alta: async (req, res) => responder(res, await dependencias.alta(pool, req.actor, req.entrada.params, req.entrada.body.predecesoraId), 201),
    baja: async (req, res) => {
      await dependencias.baja(pool, req.actor, req.entrada.params);
      return res.status(204).end();
    },
  };
}
