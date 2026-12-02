import { matchedData, validationResult } from "express-validator";
import { ErrorHttp } from "../utils/http.js";

export function cuerpoJson(req, _res, next) {
  if (!req.is("application/json")) {
    return next(new ErrorHttp(415, "TIPO_CONTENIDO", "Envía un cuerpo application/json."));
  }
  if (!req.body || Array.isArray(req.body) || typeof req.body !== "object") {
    return next(new ErrorHttp(422, "VALIDACION", "El cuerpo debe ser un objeto JSON."));
  }
  return next();
}

export function validarCampos(ubicacion, campos, { alMenosUno = false } = {}) {
  return (req, _res, next) => {
    const claves = Object.keys(req[ubicacion] ?? {});
    if ((alMenosUno && claves.length === 0) || claves.some((clave) => !campos.includes(clave))) {
      return next(new ErrorHttp(422, "VALIDACION", "La solicitud contiene campos no admitidos o carece de campos requeridos."));
    }
    return next();
  };
}

export function resultadoValidacion(req, _res, next) {
  const errores = validationResult(req).array({ onlyFirstError: true });
  if (errores.length) {
    return next(new ErrorHttp(
      422, "VALIDACION", "Revisa los campos indicados.",
      errores.map(({ path, msg }) => ({ campo: path, mensaje: msg })),
    ));
  }
  req.entrada = Object.fromEntries(
    ["body", "query", "params"].map((ubicacion) => [ubicacion, matchedData(req, { locations: [ubicacion] })]),
  );
  return next();
}
