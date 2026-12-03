const base = "/api/v1";
let sesion = null;
let vence;
let alExpirar = () => {};

export class ErrorApi extends Error {
  constructor(mensaje, estado = 0, problema = {}) {
    super(mensaje);
    this.estado = estado;
    this.codigo = problema.codigo;
    this.campos = problema.errores ?? [];
  }
}

export function usuarioActual() {
  return sesion?.usuario ?? null;
}

export function limpiarSesion() {
  clearTimeout(vence);
  sesion = null;
}

export function abrirSesion(datos) {
  limpiarSesion();
  sesion = datos;
  vence = setTimeout(expirar, datos.expiraEnSegundos * 1000);
}

export function observarExpiracion(callback) {
  alExpirar = callback;
}

function expirar() {
  limpiarSesion();
  alExpirar();
}

export function consulta(filtros = {}) {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor !== "" && valor !== null && valor !== undefined) parametros.set(clave, valor);
  }
  return parametros.size ? "?" + parametros.toString() : "";
}

export async function api(ruta, { method = "GET", datos, filtros, signal, publico = false, contenido } = {}) {
  const headers = { Accept: (contenido ?? "application/json") + ", application/problem+json" };
  const actual = sesion;
  const multipart = datos instanceof FormData;
  if (!publico && actual) headers.Authorization = "Bearer " + actual.accessToken;
  if (datos !== undefined && !multipart) headers["Content-Type"] = "application/json";
  let respuesta;
  try {
    respuesta = await fetch(base + ruta + consulta(filtros), {
      method, headers, signal, credentials: "omit",
      body: datos === undefined || multipart ? datos : JSON.stringify(datos),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ErrorApi("No hay conexión con TaskFlow. Comprueba que el servidor esté disponible.");
  }
  if (respuesta.status === 204) return null;
  if (respuesta.ok && contenido && respuesta.headers.get("content-type")?.split(";")[0] === contenido) {
    return respuesta.blob();
  }
  const resultado = respuesta.headers.get("content-type")?.includes("json")
    ? await respuesta.json().catch(() => null) : null;
  if (respuesta.ok && resultado && !contenido) return resultado;
  if (respuesta.status === 401 && !publico && actual && sesion === actual) expirar();
  const mensajes = {
    401: publico ? "Revisa tu correo y contraseña." : "Inicia sesión de nuevo para continuar.",
    403: "Tu cuenta no tiene permiso para realizar esta operación.",
    404: "El recurso no existe o ya no está disponible para tu cuenta.",
    409: "Los datos cambiaron. Actualiza la vista y vuelve a intentar.",
    429: "Hay demasiadas solicitudes. Espera un momento y vuelve a intentar.",
  };
  const mensaje = respuesta.status >= 500 || respuesta.ok
    ? "El servidor de TaskFlow no está disponible en este momento."
    : resultado?.detail ?? mensajes[respuesta.status] ?? "No se pudo completar la solicitud.";
  throw new ErrorApi(mensaje, respuesta.status, resultado ?? {});
}

export async function todos(ruta, filtros = {}, signal) {
  const filas = [];
  for (let pagina = 1; ; pagina++) {
    const { datos, paginacion } = await api(ruta, { filtros: { ...filtros, limite: 100, pagina }, signal });
    filas.push(...datos);
    if (pagina >= paginacion.totalPaginas) return filas;
  }
}
