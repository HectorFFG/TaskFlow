import { api } from "../api/cliente.js";
import { avisar, boton, cabecera, el, enlace, fecha, paginar, panel, tabla, vacio } from "../componentes/dom.js";
import { filtrosAnaliticos, listarProyectosAnaliticos } from "../componentes/filtros-analiticos.js";
import { campo, opcion } from "../componentes/formularios.js";
import { rolAdmin } from "../dominio.js";

const tipos = {
  proyectos: "Estado de proyectos", tareas: "Detalle de tareas", vencidas: "Tareas vencidas",
  productividad: "Productividad de equipos", resumen: "Resumen general",
};
const formatos = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

function mostrable(columna, valor) {
  if (valor === null) return "—";
  if (columna.tipo === "fecha") return fecha(valor);
  if (columna.tipo === "porcentaje") return valor + " %";
  return valor;
}

async function descargar(ctx, ruta, tipo, formato, filtros, reportado, control) {
  control.disabled = true;
  control.setAttribute("aria-busy", "true");
  try {
    const blob = await api(ruta + "." + formato, {
      filtros: { ...filtros, huella: reportado.huella }, contenido: formatos[formato], signal: ctx.signal,
    });
    const url = URL.createObjectURL(blob);
    const link = el("a", { href: url, download: "taskflow-" + tipo + "." + formato });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    avisar("Descarga iniciada.");
  } catch (error) {
    if (error.name !== "AbortError") avisar(error.message, "error");
  } finally {
    control.disabled = false;
    control.removeAttribute("aria-busy");
  }
}

export async function vistaReportes(ctx) {
  const admin = rolAdmin(ctx.usuario);
  const proyectos = await listarProyectosAnaliticos(ctx, admin ? undefined : ctx.usuario.id);
  if (!admin && !proyectos.length && !ctx.filtros.proyectoId) {
    return el("div", { class: "pagina" }, cabecera("Reportes"),
      vacio("Sin proyectos dirigidos", "Puedes generar reportes de los proyectos que diriges. Abre un proyecto archivado para consultar sus reportes.", "file-earmark-text"),
      enlace("/proyectos", "Abrir proyectos"));
  }
  const q = { ...ctx.filtros };
  const tipo = Object.hasOwn(tipos, q.tipo) ? q.tipo : "resumen";
  if (!admin && !q.proyectoId) q.proyectoId = proyectos[0]?.id;
  const { pagina, tipo: _tipo, ...filtros } = q;
  const ruta = "/reportes/" + tipo;
  const [{ datos, paginacion }, respuesta] = await Promise.all([
    api(ruta, { filtros: { ...filtros, pagina, limite: 12 }, signal: ctx.signal }),
    q.proyectoId ? api("/dashboard", { filtros: { proyectoId: q.proyectoId }, signal: ctx.signal }) : null,
  ]);
  if (q.proyectoId && !proyectos.some((p) => p.id === q.proyectoId)) proyectos.push({ id: q.proyectoId, nombre: datos.filtros.proyecto });
  const ctxFiltro = { ...ctx, filtros: q };
  return el("div", { class: "pagina" },
    cabecera("Reportes", "Vista previa y exportación de datos dentro de tu ámbito.", boton("Actualizar vista previa", ctx.recargar,
      { simbolo: "arrow-clockwise" })),
    panel(null, filtrosAnaliticos(ctxFiltro, proyectos, respuesta?.datos.opciones ?? { equipos: [], responsables: [] }, {
      global: admin, extra: [campo("tipo", "Tipo de reporte", { valor: tipo,
        lista: Object.entries(tipos).map(([id, titulo]) => opcion(id, titulo)) })],
      aplicar: (f) => ctx.ir(ctx.ruta, f),
    }), null, "panel-filtros"),
    panel(datos.titulo, el("div", {},
      el("div", { class: "reporte-resumen" }, el("span", {}, paginacion.total + (paginacion.total === 1 ? " fila" : " filas")),
        el("span", {}, "Proyecto · " + datos.filtros.proyecto), el("span", {}, "Estado · " + datos.filtros.estado)),
      tabla("Vista previa de " + datos.titulo.toLowerCase(), datos.columnas.map((c) => c.titulo),
        datos.filas.map((fila) => datos.columnas.map((c) => mostrable(c, fila[c.clave]))), "La exportación incluirá los encabezados."),
      paginar(paginacion, (p) => ctx.ir(ctx.ruta, { ...q, tipo, pagina: p }))),
    el("div", { class: "acciones" },
      boton("Descargar PDF", (e) => descargar(ctx, ruta, tipo, "pdf", filtros, datos, e.currentTarget), { clase: "btn btn-primary", simbolo: "file-earmark-pdf" }),
      boton("Descargar Excel", (e) => descargar(ctx, ruta, tipo, "xlsx", filtros, datos, e.currentTarget), { simbolo: "file-earmark-spreadsheet" })),
    "panel-tabla"));
}
