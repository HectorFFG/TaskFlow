export class ErrorHttp extends Error {
  constructor(estado, codigo, detalle, errores) {
    super(detalle);
    this.estado = estado;
    this.codigo = codigo;
    this.errores = errores;
  }
}

export function responder(res, datos, estado = 200) {
  return res.status(estado).json({ datos });
}

export const sesionInvalida = () =>
  new ErrorHttp(401, "SESION_INVALIDA", "Inicia sesión con una sesión válida.");
export const credencialesInvalidas = () =>
  new ErrorHttp(401, "CREDENCIALES_INVALIDAS", "Las credenciales no son válidas.");
export const accesoDenegado = () =>
  new ErrorHttp(403, "ACCESO_DENEGADO", "Tu cuenta no tiene permiso para esta operación.");
export const recursoAusente = () =>
  new ErrorHttp(404, "NO_ENCONTRADO", "El recurso solicitado no existe.");
