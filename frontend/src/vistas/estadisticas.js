import {
  ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, Legend,
  LineController, LineElement, LinearScale, PointElement, Tooltip,
} from "chart.js";
import { api } from "../api/cliente.js";
import { boton, cabecera, el, enlace, fecha, icono, instante, panel, tabla, vacio } from "../componentes/dom.js";
import { filtrosAnaliticos, listarProyectosAnaliticos } from "../componentes/filtros-analiticos.js";
import { accionLegible, prioridades, rutaProyecto } from "../dominio.js";
import { contextoProyecto, encabezadoProyecto } from "./proyectos.js";

Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, Legend,
  LineController, LineElement, LinearScale, PointElement, Tooltip);

const kpis = [
  ["proyectosActivos", "Proyectos activos", "folder2-open", "azul"],
  ["tareas", "Total de tareas", "check2-square", "violeta"],
  ["pendientes", "Pendientes", "circle", "gris"],
  ["enProceso", "En proceso", "circle-half", "azul"],
  ["finalizadas", "Finalizadas", "check-circle", "verde"],
  ["vencidas", "Vencidas", "exclamation-circle", "ambar"],
];

function numero(valor) {
  return new Intl.NumberFormat("es-HN", { maximumFractionDigits: 2 }).format(valor);
}

function indicador(nombre, valor, simbolo, color) {
  return el("div", { class: "indicador" },
    el("div", { class: "indicador-contenido" }, el("span", { class: "indicador-icono " + color }, icono(simbolo)),
      el("span", {}, el("strong", {}, numero(valor)), el("small", {}, nombre))));
}

function grafico(definiciones, { titulo, tipo, etiquetas, valores, encabezados, filas, maximo, unidad, colores }) {
  const muestra = valores.length > 0 && (tipo !== "doughnut" || valores.some(Boolean));
  const canvas = muestra ? el("canvas", { role: "img", "aria-label": titulo + ". Consulta la tabla para acceder a los valores." }) : null;
  if (canvas) definiciones.push({ canvas, tipo, etiquetas, valores, maximo, unidad, colores });
  return panel(titulo, el("div", {},
    canvas ? el("div", { class: "lienzo-estadistico " + (tipo === "doughnut" ? "grafico-dona" : "") }, canvas)
      : vacio("Sin datos para graficar", "Prueba con otros filtros.", "bar-chart"),
    el("details", { class: "grafico-tabla" }, el("summary", {}, "Ver datos de " + titulo.toLowerCase()),
      tabla(titulo, encabezados, filas))), null, "panel-grafico");
}

function activarGraficos(ctx, definiciones) {
  const graficos = [];
  const marco = requestAnimationFrame(() => {
    const tema = getComputedStyle(document.documentElement);
    const texto = tema.getPropertyValue("--suave").trim();
    const rejilla = tema.getPropertyValue("--borde").trim();
    for (const { canvas, tipo, etiquetas, valores, maximo, unidad, colores } of definiciones) {
      if (ctx.signal.aborted || !canvas.isConnected) break;
      const dona = tipo === "doughnut";
      const barras = tipo === "bar";
      const ticks = { color: texto, precision: 0, ...(maximo && { callback: (valor) => valor + " %" }) };
      const escala = { beginAtZero: true, max: maximo, ticks, grid: { color: rejilla } };
      const categorias = { ticks: { color: texto, autoSkip: !barras, maxTicksLimit: 8 }, grid: { display: false } };
      graficos.push(new Chart(canvas, {
        type: tipo, data: { labels: etiquetas, datasets: [{
          label: unidad || "Tareas", data: valores,
          backgroundColor: colores ?? (barras ? "#537ee4" : "#6baeef"),
          borderColor: dona ? "transparent" : "#6597f5", borderWidth: dona ? 0 : 2,
          borderRadius: barras ? 5 : 0, pointRadius: 2, tension: 0.25,
        }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false, cutout: "72%", indexAxis: barras ? "y" : "x",
          scales: dona ? {} : barras ? { x: escala, y: categorias } : { x: categorias, y: escala },
          plugins: {
            legend: { display: dona, position: "bottom", labels: { color: texto, usePointStyle: true, boxWidth: 8 } },
            tooltip: { callbacks: { label: (d) => numero(d.raw) + (unidad === "Avance" ? " %" : " tareas") } },
          },
        },
      }));
    }
  });
  ctx.limpiar(() => {
    cancelAnimationFrame(marco);
    graficos.forEach((chart) => chart.destroy());
  });
}

export async function estadisticas(ctx) {
  const proyecto = ctx.ids[0] ? (await contextoProyecto(ctx)).proyecto : null;
  const q = ctx.filtros;
  const actual = proyecto ? rutaProyecto(proyecto.id) + "/dashboard" : "/dashboard";
  const [{ datos }, proyectos] = await Promise.all([
    api(actual, { filtros: q, signal: ctx.signal }),
    proyecto ? [] : listarProyectosAnaliticos(ctx),
  ]);
  const { indicadores: i } = datos;
  const definiciones = [];
  const proyectoSeleccionado = proyecto ?? proyectos.find((p) => p.id === q.proyectoId);
  const estado = ["Pendiente", "En proceso", "Finalizado"];
  const totalesEstado = [i.pendientes, i.enProceso, i.finalizadas];
  const barras = datos.avancePorProyecto;
  const semanas = datos.finalizadasPorSemana;
  const avance = indicador("Avance general", i.avance, "percent", "azul");
  avance.querySelector("strong").append(" %");
  const cumplimiento = i.finalizadasConPlazo ? numero(100 * i.aTiempo / i.finalizadasConPlazo) + " % a tiempo" : "Sin cierres con plazo";

  const controles = panel(null, filtrosAnaliticos(ctx, proyectos, datos.opciones, {
    fijo: Boolean(proyecto), aplicar: (f) => ctx.ir(ctx.ruta, f),
  }), null, "panel-filtros");
  const graficos = el("div", { class: "estadisticas-graficos" },
    grafico(definiciones, {
      titulo: "Tareas por estado", tipo: "doughnut", etiquetas: estado, valores: totalesEstado,
      encabezados: ["Estado", "Tareas"], filas: estado.map((nombre, index) => [nombre, totalesEstado[index]]),
      colores: ["#9cabc4", "#5583ee", "#3da98c"],
    }),
    grafico(definiciones, {
      titulo: "Proyectos en marcha", tipo: "bar", etiquetas: barras.map((p) => Array.from(p.nombre).length > 29 ? p.nombre.slice(0, 27) + "…" : p.nombre),
      valores: barras.map((p) => p.avance), maximo: 100, unidad: "Avance",
      encabezados: ["Proyecto", "Finalizadas", "Avance"], filas: barras.map((p) =>
        [enlace(rutaProyecto(p.id), p.nombre), p.finalizadas + " de " + p.tareas, numero(p.avance) + " %"]),
    }),
    grafico(definiciones, {
      titulo: "Finalizadas por semana", tipo: "line", etiquetas: semanas.map((s) => fecha(s.semanaInicio)),
      valores: semanas.map((s) => s.finalizadas), encabezados: ["Inicio de semana", "Finalizadas"],
      filas: semanas.map((s) => [fecha(s.semanaInicio), s.finalizadas]),
    }));
  activarGraficos(ctx, definiciones);
  return el("div", { class: "pagina inicio dashboard" },
    proyecto ? encabezadoProyecto(ctx, proyecto, "Seguimiento", boton("Actualizar estadísticas", ctx.recargar, { simbolo: "arrow-clockwise" }))
      : cabecera("Inicio", proyectoSeleccionado ? "Estadísticas de " + proyectoSeleccionado.nombre + "." : "Estadísticas de tus proyectos autorizados.",
        [boton("Actualizar estadísticas", ctx.recargar, { simbolo: "arrow-clockwise" }),
          enlace("/proyectos", "Ver proyectos", "btn btn-primary", "folder2-open")]),
    controles,
    el("div", { class: "indicadores indicadores-dashboard", "aria-label": "Indicadores del dashboard" },
      kpis.map(([clave, titulo, simbolo, color]) => indicador(titulo, i[clave], simbolo, color))),
    graficos,
    el("div", { class: "indicadores indicadores-adicionales", "aria-label": "Seguimiento complementario" },
      avance, indicador("Próximos vencimientos", i.proximas, "calendar3", "ambar"),
      indicador("Integrantes activos visibles", i.integrantes, "people", "verde")),
    el("div", { class: "reparto" },
      panel("Cumplimiento de fechas", el("div", { class: "dato-cumplimiento" }, el("strong", {}, cumplimiento),
        el("p", {}, i.aTiempo + " de " + i.finalizadasConPlazo + " tareas finalizadas con fecha límite."))),
      panel("Distribución por prioridad", tabla("Distribución por prioridad", ["Prioridad", "Tareas", "Vencidas"],
        datos.prioridades.map((p) => [prioridades[p.codigo], p.tareas, p.vencidas])))),
    el("div", { class: "reparto" },
      panel("Carga de trabajo", tabla("Carga de trabajo", ["Integrante", "Asignadas", "Finalizadas", "Vencidas"],
        datos.carga.map((p) => [p.nombre, p.tareas, p.finalizadas, p.vencidas]), "Aparecen los integrantes visibles con tareas asignadas.")),
      panel("Actividad reciente", datos.actividad.length ? el("ol", { class: "eventos actividad-eventos" }, datos.actividad.map((a) =>
        el("li", {}, el("span", { class: "evento-icono" }, icono("clock-history")),
          el("div", {}, el("strong", {}, accionLegible(a.accion)),
            enlace(rutaProyecto(a.proyectoId), a.proyecto), el("time", { datetime: a.ocurridoEn }, instante(a.ocurridoEn))))))
        : vacio("Sin actividad en el ámbito actual", null, "clock-history"))));
}
