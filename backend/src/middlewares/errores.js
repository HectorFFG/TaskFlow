import { STATUS_CODES } from "node:http";
import { ErrorHttp } from "../utils/http.js";

const cuerpos = new Map([
  ["entity.parse.failed", new ErrorHttp(400, "JSON_INVALIDO", "El cuerpo JSON no se pudo interpretar.")],
  ["request.size.invalid", new ErrorHttp(400, "CUERPO_INVALIDO", "El tamaño del cuerpo es incorrecto.")],
  ["request.aborted", new ErrorHttp(400, "CUERPO_INVALIDO", "La solicitud quedó incompleta.")],
  ["entity.too.large", new ErrorHttp(413, "CUERPO_GRANDE", "El cuerpo excede el tamaño permitido.")],
  ["encoding.unsupported", new ErrorHttp(415, "TIPO_CONTENIDO", "La codificación del cuerpo no es compatible.")],
  ["charset.unsupported", new ErrorHttp(415, "TIPO_CONTENIDO", "Usa JSON con codificación UTF-8.")],
]);

export function manejarErrores(registrar) {
  return (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const conocido = error instanceof ErrorHttp ? error : cuerpos.get(error.type);
    const problema = conocido ?? new ErrorHttp(500, "ERROR_INTERNO", "No se pudo completar la solicitud.");
    if (problema.estado >= 500) {
      registrar({ evento: "error_http", solicitudId: req.solicitudId, estado: problema.estado });
    }
    if (problema.estado === 401) res.set("WWW-Authenticate", 'Bearer realm="TaskFlow"');
    return res.status(problema.estado).type("application/problem+json").json({
      type: "about:blank",
      title: STATUS_CODES[problema.estado],
      status: problema.estado,
      detail: problema.message,
      instance: `urn:uuid:${req.solicitudId}`,
      codigo: problema.codigo,
      solicitudId: req.solicitudId,
      ...(problema.errores && { errores: problema.errores }),
    });
  };
}
