import { param, query } from "express-validator";
import { reportes } from "../config/reportes.js";
import { ErrorHttp } from "../utils/http.js";
import { resultadoValidacion, validarCampos } from "./entrada.js";
import { estados, fechaConsulta, idConsulta, idRuta, reglasPagina } from "./trabajo.js";

function intervalo(req, _res, next) {
  const { params, query: filtros } = req.entrada;
  const { desde, hasta, equipoId, responsableId } = filtros;
  if ((desde || hasta) && (!desde || !hasta || desde > hasta || Date.parse(hasta) - Date.parse(desde) > 365 * 86400000)) {
    throw new ErrorHttp(422, "INTERVALO_INVALIDO", "Indica fechas de inicio y fin en orden con un máximo de 366 días.");
  }
  if ((equipoId || responsableId) && !params.proyectoId && !filtros.proyectoId) {
    throw new ErrorHttp(422, "PROYECTO_REQUERIDO", "Selecciona primero un proyecto para filtrar por equipo o responsable.");
  }
  return next();
}

export function validarEstadisticas({ anidada = false, reporte = false, descarga = false } = {}) {
  const ids = ["proyectoId", "equipoId", "responsableId"].filter((id) => id !== "proyectoId" || !anidada);
  const campos = [...ids, "desde", "hasta", "estado"];
  const reglas = [
    ...ids.map(idConsulta), fechaConsulta("desde"), fechaConsulta("hasta"),
    query("estado").optional().custom((v) => estados.includes(v)).withMessage("Selecciona un estado válido."),
  ];
  if (reporte && !descarga) {
    campos.push("pagina", "limite");
    reglas.push(...reglasPagina());
  }
  if (descarga) {
    campos.push("huella");
    reglas.push(query("huella").optional().custom((v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v))
      .withMessage("La huella de la vista previa es inválida."));
  }
  return [
    ...(anidada ? [idRuta("proyectoId")] : []),
    ...(reporte ? [param("tipo").isIn(Object.keys(reportes)).withMessage("Selecciona un reporte válido.")] : []),
    ...(descarga ? [param("formato").isIn(["pdf", "xlsx"]).withMessage("Usa PDF o XLSX.")] : []),
    validarCampos("query", campos), ...reglas, resultadoValidacion, intervalo,
  ];
}
