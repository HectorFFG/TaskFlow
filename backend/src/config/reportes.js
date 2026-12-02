const columna = (clave, titulo, ancho, tipo = "texto") => ({ clave, titulo, ancho, tipo });
const c = columna;
const n = (clave, titulo, ancho = 10) => c(clave, titulo, ancho, "entero");
const avance = c("avance", "Avance", 13, "porcentaje");
const proyecto = c("proyecto", "Proyecto", 27);
const fecha = (clave, titulo) => c(clave, titulo, 15, "fecha");
const tarea = [
  proyecto, c("titulo", "Tarea", 40), c("responsable", "Responsable", 23),
  c("estado", "Estado", 14), c("prioridad", "Prioridad", 11),
  fecha("fechaInicio", "Inicio"), fecha("fechaVencimiento", "Vencimiento"), fecha("fechaCierre", "Cierre"), c("vencida", "Vencida", 10, "booleano"),
];

export const reportes = {
  proyectos: { titulo: "Estado de proyectos", columnas: [
    c("nombre", "Proyecto", 32), c("lider", "Líder", 24), c("estado", "Estado", 12),
    fecha("fechaInicio", "Fecha de inicio"), fecha("fechaFin", "Fecha final"), n("tareas", "Tareas"), avance,
  ] },
  tareas: { titulo: "Detalle de tareas", columnas: tarea },
  vencidas: { titulo: "Tareas vencidas", columnas: tarea.filter(({ clave }) => !["vencida", "fechaCierre"].includes(clave)) },
  productividad: { titulo: "Productividad de equipos", columnas: [
    proyecto, c("nombre", "Equipo", 23), n("integrantes", "Integrantes", 13), n("tareas", "Asignadas"),
    n("finalizadas", "Finalizadas", 12), n("vencidas", "Vencidas"), n("aTiempo", "A tiempo"), avance,
  ] },
  resumen: { titulo: "Resumen general", columnas: [
    c("nombre", "Proyecto", 28), n("tareas", "Tareas"), n("pendientes", "Pendientes", 13),
    n("enProceso", "En proceso", 13), n("finalizadas", "Finalizadas", 13), n("vencidas", "Vencidas"),
    n("finalizadasConPlazo", "Cierres con plazo", 15), n("aTiempo", "A tiempo"), avance,
  ] },
};

export const estadosReporte = { pendiente: "Pendiente", en_proceso: "En proceso", finalizado: "Finalizado" };
const prioridades = { baja: "Baja", media: "Media", alta: "Alta", urgente: "Urgente" };

export function valorReporte(col, fila) {
  const valor = fila[col.clave] ?? null;
  if (col.clave === "estado") return estadosReporte[valor] ?? valor;
  if (col.clave === "prioridad") return prioridades[valor] ?? valor;
  if (col.tipo === "booleano") return valor ? "Sí" : "No";
  return valor;
}

export const metricasReporte = [
  ["proyectosActivos", "Proyectos activos"], ["tareas", "Tareas"], ["pendientes", "Pendientes"],
  ["enProceso", "En proceso"], ["finalizadas", "Finalizadas"], ["vencidas", "Vencidas"], ["avance", "Avance"],
  ["finalizadasConPlazo", "Finalizadas con plazo"], ["aTiempo", "Finalizadas a tiempo"],
];
