import { body, param, query } from "express-validator";
import { cuerpoJson, resultadoValidacion, validarCampos } from "./entrada.js";

export const rolesCuenta = ["administrador", "lider", "colaborador"];
export const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export function claveValida(clave, minimo = 12) {
  return typeof clave === "string" && !clave.includes("\0") &&
    clave.length >= minimo && Buffer.byteLength(clave, "utf8") <= 72;
}

export const correoValido = () => body("correo").isString().withMessage("Indica un correo válido.").bail()
  .trim().toLowerCase().isEmail().isLength({ max: 254 }).withMessage("Indica un correo válido.");
const nombre = () => body("nombre").isString().withMessage("Indica un nombre.").bail()
  .trim().isLength({ min: 1, max: 120 }).withMessage("El nombre debe tener de 1 a 120 caracteres.")
  .custom((valor) => !valor.includes("\0")).withMessage("El nombre contiene un carácter no permitido.");
const rol = () => body("rol").isString().bail().isIn(rolesCuenta).withMessage("Indica un rol válido.");
const clave = (campo, minimo = 12) => body(campo).custom((valor) => claveValida(valor, minimo))
  .withMessage(minimo === 1 ? "Indica una contraseña de hasta 72 bytes." : "Usa al menos 12 caracteres y hasta 72 bytes.");
const id = () => param("usuarioId").matches(uuid).withMessage("Indica un identificador UUID válido.");
const textoConsulta = (campo) => query(campo).optional().isString().withMessage("Usa un solo valor.").bail();

export const validarLogin = [
  cuerpoJson, validarCampos("body", ["correo", "contrasena"]),
  correoValido(), clave("contrasena", 1), resultadoValidacion,
];
export const validarCambioClave = [
  cuerpoJson, validarCampos("body", ["contrasenaActual", "contrasenaNueva"]),
  clave("contrasenaActual", 1), clave("contrasenaNueva"), resultadoValidacion,
];
export const validarAlta = [
  cuerpoJson, validarCampos("body", ["nombre", "correo", "contrasena", "rol"]),
  nombre(), correoValido(), clave("contrasena"), rol(), resultadoValidacion,
];
export const validarEdicion = [
  cuerpoJson, validarCampos("body", ["nombre", "correo", "contrasena"], { alMenosUno: true }),
  id(), nombre().optional(), correoValido().optional(),
  clave("contrasena").optional(), resultadoValidacion,
];
export const validarRol = [
  cuerpoJson, validarCampos("body", ["rol"]), id(), rol(), resultadoValidacion,
];
export const validarActivacion = [
  cuerpoJson, validarCampos("body", ["activo"]), id(),
  body("activo").custom((valor) => typeof valor === "boolean").withMessage("Indica true o false."),
  resultadoValidacion,
];
export const validarId = [id(), resultadoValidacion];
export const validarLista = [
  validarCampos("query", ["buscar", "rol", "activo", "orden", "direccion", "pagina", "limite"]),
  textoConsulta("buscar").trim().isLength({ max: 100 }).withMessage("Usa hasta 100 caracteres.")
    .custom((valor) => !valor.includes("\0")).withMessage("La búsqueda contiene un carácter no permitido."),
  textoConsulta("rol").isIn(rolesCuenta).withMessage("Indica un rol válido."),
  textoConsulta("activo").isIn(["true", "false"]).withMessage("Indica true o false.").toBoolean(),
  textoConsulta("orden").isIn(["nombre", "creacion"]).withMessage("Usa nombre o creacion."),
  textoConsulta("direccion").isIn(["asc", "desc"]).withMessage("Usa asc o desc."),
  textoConsulta("pagina").isInt({ min: 1, max: 2147483647 }).withMessage("Indica una página válida.").toInt(),
  textoConsulta("limite").isInt({ min: 1, max: 100 }).withMessage("Indica un límite de 1 a 100.").toInt(),
  resultadoValidacion,
];

export async function validarAdministradorInicial(datos) {
  const solicitud = { body: datos };
  await Promise.all([nombre(), correoValido(), clave("contrasena")].map((regla) => regla.run(solicitud)));
  return new Promise((resolver, rechazar) => resultadoValidacion(solicitud, null, (error) => {
    if (error) rechazar(error);
    else resolver(solicitud.entrada.body);
  }));
}
