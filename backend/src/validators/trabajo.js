import { body, param, query } from "express-validator";
import { ErrorHttp } from "../utils/http.js";
import { cuerpoJson, resultadoValidacion, validarCampos } from "./entrada.js";
import { uuid } from "./usuarios.js";

export const estados = ["pendiente", "en_proceso", "finalizado"];
const prioridades = ["baja", "media", "alta", "urgente"];
const maxEntero = 2147483647;
const valorTexto = (valor) => typeof valor === "string" && !valor.includes("\0");
const valorUuid = (valor) => typeof valor === "string" && uuid.test(valor);
function valorFecha(valor) {
  if (typeof valor !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor + "T00:00:00Z");
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

export const idRuta = (campo) => param(campo).custom(valorUuid).withMessage("Indica un identificador UUID.").toLowerCase();
const idCuerpo = (campo, anulable = false) => body(campo)
  .custom((valor) => (anulable && valor === null) || valorUuid(valor)).withMessage("Indica un identificador UUID.")
  .bail()
  .customSanitizer((valor) => valor === null ? null : valor.toLowerCase());
const fechaCuerpo = (campo, anulable = false) => body(campo)
  .custom((valor) => (anulable && valor === null) || valorFecha(valor)).withMessage("Usa una fecha de calendario YYYY-MM-DD.");
const textoCuerpo = (campo, min, max, anulable = false) => body(campo)
  .custom((valor) => {
    if (anulable && valor === null) return true;
    if (!valorTexto(valor)) return false;
    const longitud = [...valor.trim()].length;
    return longitud >= min && longitud <= max;
  }).withMessage("Usa texto de " + min + " a " + max + " caracteres.")
  .bail()
  .customSanitizer((valor) => valor === null ? null : valor.trim());
const opcionCuerpo = (campo, opciones) => body(campo).custom((valor) => opciones.includes(valor))
  .withMessage("Selecciona una opción válida.");
const enteroCuerpo = (campo) => body(campo).custom((valor) => Number.isInteger(valor) && valor > 0 && valor <= maxEntero)
  .withMessage("Indica un entero positivo.");
const booleanoCuerpo = (campo) => body(campo).custom((valor) => typeof valor === "boolean").withMessage("Indica true o false.");

const textoConsulta = (campo, max = 100) => query(campo).optional()
  .custom((valor) => valorTexto(valor) && [...valor.trim()].length <= max).withMessage("Usa un solo valor de texto.")
  .trim();
const opcionConsulta = (campo, opciones) => query(campo).optional().custom((valor) => opciones.includes(valor))
  .withMessage("Selecciona una opción válida.");
export const idConsulta = (campo) => query(campo).optional().custom(valorUuid).withMessage("Indica un identificador UUID.").toLowerCase();
export const fechaConsulta = (campo) => query(campo).optional().custom(valorFecha).withMessage("Usa una fecha de calendario YYYY-MM-DD.");
const enteroConsulta = (campo, max = maxEntero) => query(campo)
  .custom((valor) => typeof valor === "string" && /^\d+$/.test(valor) && Number(valor) >= 1 && Number(valor) <= max)
  .withMessage("Indica un entero positivo dentro del límite.").toInt();
const booleanoConsulta = (campo) => opcionConsulta(campo, ["true", "false"]).toBoolean();

export const reglasPagina = () => [enteroConsulta("pagina").optional(), enteroConsulta("limite", 100).optional()];
const reglasOrden = (ordenes) => [opcionConsulta("orden", ordenes), opcionConsulta("direccion", ["asc", "desc"])];

function rangoConsulta(desde, hasta) {
  return (req, _res, next) => {
    const rango = req.entrada.query;
    if (rango[desde] && rango[hasta] && rango[desde] > rango[hasta]) {
      throw new ErrorHttp(422, "FECHAS_INVALIDAS", "La fecha inicial debe ser igual o anterior a la fecha final.");
    }
    return next();
  };
}

function entrada(ids = [], reglas = [], campos = [], ubicacion, rango) {
  const validadores = ids.map(idRuta);
  if (ubicacion === "body") {
    validadores.push(cuerpoJson, validarCampos(ubicacion, campos, { alMenosUno: true }));
  }
  if (ubicacion === "query") validadores.push(validarCampos(ubicacion, campos));
  return [...validadores, ...reglas, resultadoValidacion, ...(rango ? [rangoConsulta(...rango)] : [])];
}

const p = ["proyectoId"];
const e = [...p, "equipoId"];
const t = [...p, "tareaId"];
const c = [...t, "comentarioId"];
const s = [...t, "subtareaId"];
const nombres = ["nombre", "descripcion", "fechaInicio", "fechaFin"];
const camposTarea = ["titulo", "descripcion", "responsableId", "prioridad", "fechaInicio", "fechaVencimiento"];
const reglasTarea = () => [
  textoCuerpo("titulo", 1, 120),
  textoCuerpo("descripcion", 0, 2000, true).optional(),
  idCuerpo("responsableId", true).optional(),
  opcionCuerpo("prioridad", prioridades).optional(),
  fechaCuerpo("fechaInicio", true).optional(),
  fechaCuerpo("fechaVencimiento", true).optional(),
];
const filtrosTarea = ["buscar", "estado", "prioridad", "responsableId", "desdeVencimiento", "hastaVencimiento",
  "vencida", "vencimiento", "archivada", "orden", "direccion"];
const reglasFiltroTarea = () => [
  textoConsulta("buscar"), opcionConsulta("estado", estados), opcionConsulta("prioridad", prioridades),
  idConsulta("responsableId"), fechaConsulta("desdeVencimiento"), fechaConsulta("hastaVencimiento"),
  booleanoConsulta("vencida"), opcionConsulta("vencimiento", ["vencida", "proxima"]),
  booleanoConsulta("archivada"),
  ...reglasOrden(["vencimiento", "prioridad", "creacion", "posicion"]),
];
const fechasTarea = ["desdeVencimiento", "hastaVencimiento"];
const fechasActividad = ["desde", "hasta"];

const consulta = (ids, campos, reglas, rango) => entrada(ids, [...reglasPagina(), ...reglas],
  ["pagina", "limite", ...campos], "query", rango);
const cuerpo = (ids, campos, reglas) => entrada(ids, reglas, campos, "body");

export const reglas = {
  proyecto: entrada(p),
  equipo: entrada(e),
  integranteProyecto: entrada([...p, "usuarioId"]),
  integranteEquipo: entrada([...e, "usuarioId"]),
  tarea: entrada(t),
  dependencia: entrada([...t, "dependenciaId"]),
  altaDependencia: cuerpo(t, ["predecesoraId"], [idCuerpo("predecesoraId")]),
  comentario: entrada(c),
  subtarea: entrada(s),
  listaProyectos: consulta([], ["buscar", "estado", "liderId", "orden", "direccion", "resumen"], [
    textoConsulta("buscar"), opcionConsulta("estado", ["activo", "archivado"]), idConsulta("liderId"), booleanoConsulta("resumen"),
    ...reglasOrden(["nombre", "inicio", "creacion"]),
  ]),
  altaProyecto: cuerpo([], [...nombres, "liderId"], [
    textoCuerpo("nombre", 1, 120), textoCuerpo("descripcion", 0, 2000), fechaCuerpo("fechaInicio"),
    fechaCuerpo("fechaFin", true).optional(), idCuerpo("liderId"),
  ]),
  editarProyecto: cuerpo(p, [...nombres, "version"], [
    textoCuerpo("nombre", 1, 120).optional(), textoCuerpo("descripcion", 0, 2000).optional(),
    fechaCuerpo("fechaInicio").optional(), fechaCuerpo("fechaFin", true).optional(), enteroCuerpo("version"),
  ]),
  direccion: cuerpo(p, ["liderId", "version"], [idCuerpo("liderId"), enteroCuerpo("version")]),
  archivoProyecto: cuerpo(p, ["archivado", "version"], [booleanoCuerpo("archivado"), enteroCuerpo("version")]),
  bajaProyecto: entrada(p, [enteroConsulta("version")], ["version"], "query"),
  listaEquipos: consulta(p, ["buscar", "integranteId", "orden", "direccion"], [
    textoConsulta("buscar"), idConsulta("integranteId"), ...reglasOrden(["nombre"]),
  ]),
  altaEquipo: cuerpo(p, ["nombre", "descripcion"], [textoCuerpo("nombre", 1, 120), textoCuerpo("descripcion", 0, 2000, true).optional()]),
  editarEquipo: cuerpo(e, ["nombre", "descripcion"], [
    textoCuerpo("nombre", 1, 120).optional(), textoCuerpo("descripcion", 0, 2000, true).optional(),
  ]),
  miembrosProyecto: consulta(p, ["buscar", "orden", "direccion"], [textoConsulta("buscar"), ...reglasOrden(["nombre"])]),
  candidatosProyecto: consulta(p, ["buscar"], [textoConsulta("buscar")]),
  miembrosEquipo: consulta(e, ["buscar", "orden", "direccion"], [textoConsulta("buscar"), ...reglasOrden(["nombre"])]),
  incorporarProyecto: cuerpo(p, ["usuarioId"], [idCuerpo("usuarioId")]),
  incorporarEquipo: cuerpo(e, ["usuarioId"], [idCuerpo("usuarioId")]),
  listaTareas: consulta(p, filtrosTarea, reglasFiltroTarea(), fechasTarea),
  misTareas: consulta([], filtrosTarea.filter((campo) => !["responsableId", "archivada"].includes(campo)), reglasFiltroTarea(), fechasTarea),
  tablero: consulta(p, filtrosTarea.filter((campo) => !["archivada", "orden", "direccion"].includes(campo)), reglasFiltroTarea(), fechasTarea),
  calendario: consulta([], fechasTarea, fechasTarea.map(fechaConsulta), fechasTarea),
  calendarioProyecto: consulta(p, fechasTarea, fechasTarea.map(fechaConsulta), fechasTarea),
  proximasEntregas: consulta([], [], []),
  altaTarea: cuerpo(p, camposTarea, reglasTarea()),
  editarTarea: cuerpo(t, [...camposTarea, "version"], [...reglasTarea().map((regla) => regla.optional()), enteroCuerpo("version")]),
  moverTarea: cuerpo(t, ["estado", "posicion", "version"], [
    opcionCuerpo("estado", estados), enteroCuerpo("posicion").optional(), enteroCuerpo("version"),
  ]),
  archivoTarea: cuerpo(t, ["archivada", "version"], [booleanoCuerpo("archivada"), enteroCuerpo("version")]),
  bajaTarea: entrada(t, [enteroConsulta("version")], ["version"], "query"),
  altaSubtarea: cuerpo(t, ["titulo", "descripcion"], [textoCuerpo("titulo", 1, 120), textoCuerpo("descripcion", 0, 2000, true).optional()]),
  editarSubtarea: cuerpo(s, ["titulo", "descripcion", "version"], [
    textoCuerpo("titulo", 1, 120).optional(), textoCuerpo("descripcion", 0, 2000, true).optional(), enteroCuerpo("version"),
  ]),
  cumplimientoSubtarea: cuerpo(s, ["completada", "version"], [booleanoCuerpo("completada"), enteroCuerpo("version")]),
  ordenSubtarea: cuerpo(s, ["posicion", "version"], [enteroCuerpo("posicion"), enteroCuerpo("version")]),
  bajaSubtarea: entrada(s, [enteroConsulta("version")], ["version"], "query"),
  historial: consulta(t, ["accion", ...fechasActividad], [
    textoConsulta("accion", 64), fechaConsulta("desde"), fechaConsulta("hasta"),
  ], fechasActividad),
  listaComentarios: consulta(t, [], []),
  altaComentario: cuerpo(t, ["texto"], [textoCuerpo("texto", 1, 2000)]),
  editarComentario: cuerpo(c, ["texto"], [textoCuerpo("texto", 1, 2000)]),
  bajaComentario: entrada(c, [textoConsulta("motivo", 160)], ["motivo"], "query"),
  bitacora: consulta([], ["proyectoId", "actorId", "accion", "entidad", ...fechasActividad], [
    idConsulta("proyectoId"), idConsulta("actorId"), textoConsulta("accion", 64), textoConsulta("entidad", 64),
    fechaConsulta("desde"), fechaConsulta("hasta"),
  ], fechasActividad),
  bitacoraProyecto: consulta(p, ["actorId", "accion", "entidad", ...fechasActividad], [
    idConsulta("actorId"), textoConsulta("accion", 64), textoConsulta("entidad", 64),
    fechaConsulta("desde"), fechaConsulta("hasta"),
  ], fechasActividad),
  misActividades: consulta([], ["proyectoId", "accion", "entidad", ...fechasActividad], [
    idConsulta("proyectoId"), textoConsulta("accion", 64), textoConsulta("entidad", 64),
    fechaConsulta("desde"), fechaConsulta("hasta"),
  ], fechasActividad),
  notificaciones: consulta([], ["leida"], [booleanoConsulta("leida")]),
  notificacion: entrada(["notificacionId"]),
};
