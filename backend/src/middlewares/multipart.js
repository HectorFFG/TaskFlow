import { raw } from "express";
import multer from "multer";
import { ErrorHttp } from "../utils/http.js";

const ejecutar = (middleware, req, res) => new Promise((ok, fallo) => middleware(req, res, (error) => error ? fallo(error) : ok()));
const cuerpoLimitado = Symbol("cuerpo multipart limitado");

export function cargaMultipart({ maxArchivo, maxArchivos, maxSolicitud }) {
  const leer = raw({ type: "multipart/form-data", limit: maxSolicitud, inflate: false });
  const separar = multer({ storage: multer.memoryStorage(), preservePath: true, defParamCharset: "utf8",
    streamHandler(req, parser) { parser.end(req[cuerpoLimitado]); },
    limits: { fileSize: maxArchivo + 1, files: maxArchivos, fields: 0, parts: maxArchivos + 1, fieldNameSize: 32, headerPairs: 20 },
  }).array("archivos", maxArchivos);
  let procesando = 0;

  return (operacion) => async (req, res) => {
    if (!req.is("multipart/form-data")) throw new ErrorHttp(415, "TIPO_CONTENIDO", "Envía archivos con multipart/form-data.");
    if (procesando >= 2) throw new ErrorHttp(429, "CARGAS_SIMULTANEAS", "Espera a que terminen las cargas en curso.");
    procesando++;
    try {
      // El lector limita todo el cuerpo, incluso con transferencia por fragmentos.
      await ejecutar(leer, req, res);
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new ErrorHttp(422, "ADJUNTOS_REQUERIDOS", "Selecciona al menos un archivo.");
      req[cuerpoLimitado] = req.body;
      try {
        await ejecutar(separar, req, res);
      } catch (error) {
        if (error.code === "LIMIT_FILE_SIZE") throw new ErrorHttp(413, "ADJUNTO_GRANDE", "El archivo supera el límite por adjunto.");
        if (["LIMIT_FILE_COUNT", "LIMIT_PART_COUNT"].includes(error.code)) {
          throw new ErrorHttp(413, "DEMASIADOS_ADJUNTOS", "Envía hasta " + maxArchivos + " archivos por carga.");
        }
        throw new ErrorHttp(400, "MULTIPART_INVALIDO", "Envía únicamente archivos en el campo archivos.");
      } finally {
        delete req[cuerpoLimitado];
      }
      if (!res.destroyed) return await operacion(req, res, req.files);
    } finally {
      procesando--;
    }
  };
}
