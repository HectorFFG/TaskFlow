import { consultarAmbito } from "../models/ambito.js";
import { accesoDenegado, ErrorHttp, recursoAusente, sesionInvalida } from "../utils/http.js";
import { uuid } from "../validators/usuarios.js";

export function requerirSesion(autenticacion) {
  return async (req, _res, next) => {
    req.actor = await autenticacion.autenticar(req.get("authorization"));
    return next();
  };
}

export function autorizarRoles(...roles) {
  return (req, _res, next) => {
    if (!req.actor) throw sesionInvalida();
    if (!roles.includes(req.actor.usuario.rol)) throw accesoDenegado();
    return next();
  };
}

export async function comprobarAmbito(db, { usuarioId, proyectoId, equipoId = null, dirigir = false, escribir = false }) {
  const ambito = await consultarAmbito(db, { usuarioId, proyectoId, equipoId });
  if (!ambito || (!ambito.administrador && !ambito.dirige &&
      !(ambito.integrante && (!equipoId || ambito.integrante_equipo)))) {
    throw recursoAusente();
  }
  if (dirigir && !ambito.administrador && !ambito.dirige) throw accesoDenegado();
  if (escribir && ambito.archivado) {
    throw new ErrorHttp(409, "PROYECTO_ARCHIVADO", "El proyecto archivado es de solo lectura.");
  }
  return ambito;
}

function protegerAmbito(pool, equipo, { dirigir = false, escribir = false } = {}) {
  return async (req, _res, next) => {
    if (!req.actor) throw sesionInvalida();
    const { proyectoId, equipoId } = req.params;
    if (!uuid.test(proyectoId ?? "") || (equipo && !uuid.test(equipoId ?? ""))) {
      throw new ErrorHttp(422, "VALIDACION", "Indica identificadores UUID válidos.");
    }
    req.ambito = await comprobarAmbito(pool, {
      usuarioId: req.actor.id, proyectoId, equipoId: equipo ? equipoId : null, dirigir, escribir,
    });
    return next();
  };
}

export function autorizarProyecto(pool, opciones) {
  return protegerAmbito(pool, false, opciones);
}

export function autorizarEquipo(pool, opciones) {
  return protegerAmbito(pool, true, opciones);
}
