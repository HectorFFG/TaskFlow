import { pipeline } from "node:stream/promises";
import { responder } from "../utils/http.js";

export function controladorAdjuntos(servicio) {
  const servir = (previa) => async (req, res) => {
    const { archivo, nombre, mime, bytes } = await servicio.contenido(req.actor, req.entrada.params, previa);
    if (res.destroyed) { await archivo.close(); return; }
    if (previa) res.set("Content-Disposition", "inline");
    else res.attachment(nombre);
    res.set({ "Content-Type": mime, "Content-Length": String(bytes), "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'", "Cache-Control": "no-store" });
    try {
      await pipeline(archivo.createReadStream(), res);
    } catch (error) {
      if (!res.destroyed) throw error;
    }
  };

  return {
    consultar: async (req, res) => responder(res, await servicio.consultar(req.actor, req.entrada.params)),
    cargar: async (req, res, archivos) => responder(res, await servicio.cargar(req.actor, req.entrada.params, archivos), 201),
    descargar: servir(false),
    vista: servir(true),
    eliminar: async (req, res) => {
      await servicio.eliminar(req.actor, req.entrada.params);
      res.status(204).end();
    },
  };
}
