import "../estilos/gantt.css";
import { api, ErrorApi, todos } from "../api/cliente.js";
import { avisar, boton, cabecera, el, enlace, etiqueta, fecha, icono, paginar, panel, vacio } from "../componentes/dom.js";
import { campo, dialogo, filtros, opcion, texto } from "../componentes/formularios.js";
import { directorio, dirige, editable, estados, estadoTarea, opciones, opcionesPersonas, prioridades, prioridadTarea, rutaProyecto, rutaTarea } from "../dominio.js";
import { aFecha, escalas, esFecha, hoyLocal, isoDia, numeroDia, periodo, planificacion } from "../calendario-gantt.js";
import { nombreResponsable } from "./tareas.js";
import { conexionesGantt } from "./conexiones-gantt.js";

const formatoDia = new Intl.DateTimeFormat("es-HN", { timeZone: "UTC", day: "numeric", weekday: "short" });
const formatoSemana = new Intl.DateTimeFormat("es-HN", { timeZone: "UTC", day: "numeric", month: "short" });
const formatoMes = new Intl.DateTimeFormat("es-HN", { timeZone: "UTC", month: "short", year: "numeric" });
const formatos = { dias: formatoDia, semanas: formatoSemana, meses: formatoMes };
const anchos = { dias: 700, semanas: 736, meses: 688 };
const diasTexto = (n) => n + (n === 1 ? " día" : " días");

function editarFechas(proyecto, tarea, alGuardar) {
  const limites = { tipo: "date", min: proyecto.fechaInicio, max: proyecto.fechaFin ?? "9999-12-31" };
  dialogo({
    titulo: "Planificar " + tarea.titulo,
    descripcion: "Confirma las fechas de la tarea. Si dejas una vacía, la tarea quedará sin una barra en el cronograma.",
    campos: [
      campo("fechaInicio", "Fecha de inicio", { ...limites, valor: tarea.fechaInicio }),
      campo("fechaVencimiento", "Fecha de vencimiento", { ...limites, valor: tarea.fechaVencimiento }),
    ],
    accion: "Confirmar fechas",
    enviar: ({ fechaInicio, fechaVencimiento }) => {
      if (fechaInicio && fechaVencimiento && fechaVencimiento < fechaInicio) {
        const mensaje = "El vencimiento debe ser igual o posterior al inicio.";
        throw new ErrorApi(mensaje, 422, { errores: [{ campo: "fechaVencimiento", mensaje }] });
      }
      return api(rutaTarea(proyecto.id, tarea.id), {
        method: "PATCH", datos: { fechaInicio: texto(fechaInicio), fechaVencimiento: texto(fechaVencimiento), version: tarea.version },
      });
    },
    alCompletar: () => { avisar("Fechas guardadas."); alGuardar(); },
  });
}

function marcaHoy(rango, hoy, cabeceraPista = false) {
  if (hoy < rango.desde || hoy >= rango.hasta) return null;
  const marca = el("span", { class: "gantt-hoy", "aria-hidden": "true" }, cabeceraPista && el("span", {}, "Hoy"));
  marca.style.left = ((hoy - rango.desde + 0.5) / (rango.hasta - rango.desde) * 100) + "%";
  return marca;
}

function divisiones(rango, escala, rotulos) {
  return rango.cortes.slice(0, -1).flatMap((dia, i) => {
    const ancho = rango.cortes[i + 1] - dia;
    if (ancho <= 0) return [];
    const fecha = aFecha(dia);
    const finSemana = escala === "dias" && [0, 6].includes(fecha.getUTCDay());
    const elemento = el("span", { class: "gantt-division" + (finSemana ? " gantt-fin-semana" : "") },
      rotulos && formatos[escala].format(fecha));
    elemento.style.flexGrow = String(ancho);
    return [elemento];
  });
}

function barraTarea(tarea, plan, rango, mostrarFecha) {
  if (!plan) return el("span", { class: "gantt-sin-barra" }, icono("calendar-x"), "Sin programación suficiente");
  const desde = Math.max(plan.desde, rango.desde);
  const hasta = Math.min(plan.hasta, rango.hasta);
  if (desde >= hasta) return boton("Ir a sus fechas", () => mostrarFecha(tarea.fechaInicio, true), {
    clase: "btn btn-link gantt-fuera", simbolo: "calendar-event",
  });
  const clases = ["gantt-barra", tarea.vencida ? "vencida" : tarea.estado];
  if (tarea.dependencias?.pendientes) clases.push("gantt-bloqueada");
  if (plan.desde < rango.desde) clases.push("gantt-recorte-inicio");
  if (plan.hasta > rango.hasta) clases.push("gantt-recorte-fin");
  const intervalo = `${fecha(tarea.fechaInicio)} – ${fecha(tarea.fechaVencimiento)} (${diasTexto(plan.duracion)})`;
  const ancla = enlace(rutaTarea(tarea.proyectoId, tarea.id), el("span", { class: "visually-hidden" },
    `Abrir detalle de ${tarea.titulo}, ${intervalo}`), clases.join(" "));
  ancla.title = tarea.titulo + " · " + intervalo;
  const total = rango.hasta - rango.desde;
  ancla.style.left = ((desde - rango.desde) / total * 100) + "%";
  ancla.style.width = ((hasta - desde) / total * 100) + "%";
  return ancla;
}

function fila(tarea, nombres, { rango, escala, hoy, mostrarFecha, editar }) {
  const plan = planificacion(tarea);
  const detalle = enlace(rutaTarea(tarea.proyectoId, tarea.id), tarea.titulo, "gantt-titulo");
  const edicion = editar && boton("Editar fechas", () => editar(tarea), {
    simbolo: "pencil", clase: "btn btn-link gantt-editar",
  });
  return el("li", { class: "gantt-fila", "data-tarea": tarea.id },
    el("div", { class: "gantt-ficha" }, detalle, el("span", { class: "gantt-responsable" }, icono("person"), nombreResponsable(tarea, nombres)),
      el("div", { class: "gantt-etiquetas" }, estadoTarea(tarea.estado), prioridadTarea(tarea.prioridad),
        tarea.dependencias?.pendientes > 0 && etiqueta("Bloqueada", "urgente", "lock"),
        tarea.vencida && etiqueta("Vencida", "urgente", "exclamation-circle")),
      el("div", { class: "gantt-fechas" }, el("small", {}, "Inicio ", fecha(tarea.fechaInicio)),
        el("small", {}, "Vence ", fecha(tarea.fechaVencimiento)),
        el("small", {}, "Duración ", plan ? diasTexto(plan.duracion) : "sin estimar")), edicion),
    el("div", { class: "gantt-pista" },
      el("div", { class: "gantt-divisiones", "aria-hidden": "true" }, divisiones(rango, escala, false)),
      barraTarea(tarea, plan, rango, mostrarFecha), marcaHoy(rango, hoy)));
}

function cronograma(ctx, proyecto, tareas, nombres, vista) {
  const hoy = numeroDia(hoyLocal());
  const intervalo = el("span", { role: "status", class: "gantt-intervalo" });
  const matriz = el("div", { class: "gantt-matriz" });
  const conexiones = conexionesGantt(matriz, tareas, ctx.signal);
  const region = el("div", { class: "gantt-scroll", tabindex: "0", role: "region", "aria-label": "Cronograma de tareas" }, matriz);
  const entrada = campo("fecha", "Ir a fecha", { tipo: "date", min: "0001-01-01", max: "9999-12-31", valor: vista.fecha });
  const inputFecha = entrada.querySelector("input");
  const escalasUi = Object.entries(escalas).map(([id, rotulo]) => [id, boton(rotulo, () => {
    vista.escala = id;
    dibujar();
  })]);
  const desplazar = (clave) => mostrarFecha(isoDia(periodo(vista.fecha, vista.escala)[clave]));
  const anterior = boton("Periodo anterior", () => desplazar("anterior"), { simbolo: "chevron-left" });
  const siguiente = boton("Periodo siguiente", () => desplazar("siguiente"), { simbolo: "chevron-right" });
  const editar = editable(ctx.usuario, proyecto) && ((tarea) => editarFechas(proyecto, tarea,
    () => ctx.ir(ctx.ruta, { ...ctx.filtros, proyectoId: proyecto.id, ...vista })));

  function mostrarFecha(nuevaFecha, enfocar = false) {
    vista.fecha = nuevaFecha;
    dibujar();
    if (enfocar) region.focus();
  }

  function dibujar() {
    const { fecha: referencia, escala } = vista;
    const rango = periodo(referencia, escala);
    const mismaFecha = numeroDia(referencia);
    inputFecha.value = referencia;
    anterior.disabled = rango.anterior === mismaFecha;
    siguiente.disabled = rango.siguiente === mismaFecha;
    for (const [id, control] of escalasUi) control.setAttribute("aria-pressed", String(id === escala));
    intervalo.textContent = fecha(isoDia(rango.desde)) + " – " + fecha(isoDia(rango.hasta - 1));
    matriz.style.setProperty("--gantt-ancho", anchos[escala] + "px");
    matriz.replaceChildren(el("div", { class: "gantt-cabecera" },
      el("span", { class: "gantt-ficha" }, "Tareas"),
      el("div", { class: "gantt-pista" }, el("div", { class: "gantt-divisiones" }, divisiones(rango, escala, true)),
        marcaHoy(rango, hoy, true))),
    el("ul", { class: "gantt-filas", role: "list", "aria-label": "Tareas del cronograma" },
      tareas.map((t) => fila(t, nombres, { rango, escala, hoy, mostrarFecha, editar }))));
    region.scrollTo(0, 0);
    conexiones.actualizar();
  }

  inputFecha.addEventListener("change", () => { if (esFecha(inputFecha.value)) mostrarFecha(inputFecha.value); });
  dibujar();
  return el("div", { class: "gantt-cronograma" },
    el("div", { class: "gantt-herramientas" },
      el("div", { class: "selector-vista", role: "group", "aria-label": "Escala temporal" }, escalasUi.map(([, control]) => control)),
      el("div", { class: "acciones" }, anterior, boton("Hoy", () => mostrarFecha(isoDia(hoy))), siguiente), entrada),
    intervalo, conexiones.controles, region,
    el("ul", { class: "gantt-leyenda", role: "list", "aria-label": "Leyenda del cronograma" },
      [...Object.entries(estados), ["vencida", "Vencida"], ["incompleta", "Sin programación suficiente"], ["hoy", "Fecha actual"]]
        .map(([estado, rotulo]) => el("li", {}, el("span", { class: "gantt-muestra " + estado, "aria-hidden": "true" }), rotulo))));
}

export async function gantt(ctx) {
  const [activos, archivados] = await Promise.all([
    todos("/proyectos", {}, ctx.signal), todos("/proyectos", { estado: "archivado" }, ctx.signal),
  ]);
  const proyectos = [...activos, ...archivados];
  const encabezado = cabecera("Gantt", "Consulta el cronograma de tareas por proyecto.");
  if (!proyectos.length) return el("div", { class: "pagina" }, encabezado,
    vacio("Sin proyectos disponibles", "Los proyectos a los que tengas acceso aparecerán aquí.", "calendar3"));
  const q = ctx.filtros;
  const proyecto = (q.proyectoId ? proyectos.find((p) => p.id === q.proyectoId.toLowerCase()) : proyectos[0]) ?? null;
  const vista = { fecha: esFecha(q.fecha) ? q.fecha : hoyLocal(), escala: Object.hasOwn(escalas, q.escala) ? q.escala : "semanas" };
  const ir = (proyectoId, filtros = {}) => ctx.ir(ctx.ruta, { proyectoId, ...vista, ...filtros });
  const selector = campo("proyectoId", "Proyecto", { valor: proyecto?.id, lista: [
    opcion("", "Selecciona un proyecto"), ...proyectos.map((p) => opcion(p.id, p.nombre + (p.estado === "archivado" ? " (archivado)" : ""))),
  ] });
  const control = selector.querySelector("select");
  control.value = proyecto?.id ?? "";
  control.addEventListener("change", () => ir(control.value || "ninguno"));
  if (!proyecto) return el("div", { class: "pagina gantt-pagina" }, encabezado, panel(null, selector, null, "gantt-controles"),
    vacio("Selecciona un proyecto disponible", "Elige un proyecto de la lista para consultar sus tareas.", "calendar3"));

  const base = rutaProyecto(proyecto.id);
  const gestiona = dirige(ctx.usuario, proyecto);
  const responsableId = gestiona || q.responsableId === ctx.usuario.id ? q.responsableId : undefined;
  const filtrosTareas = { responsableId, estado: q.estado, prioridad: q.prioridad };
  const [{ datos: tareas, paginacion }, personas] = await Promise.all([
    api(base + "/tareas", { filtros: { ...filtrosTareas, pagina: q.pagina, limite: 20 }, signal: ctx.signal }),
    gestiona ? todos(base + "/integrantes", {}, ctx.signal) : [ctx.usuario],
  ]);
  const controles = filtros([
    campo("responsableId", "Responsable", { valor: responsableId, lista: [opcion("", "Todos"), ...opcionesPersonas(personas)] }),
    campo("prioridad", "Prioridad", { valor: q.prioridad, lista: [opcion("", "Todas"), ...opciones(prioridades)] }),
    campo("estado", "Estado", { valor: q.estado, lista: [opcion("", "Todos"), ...opciones(estados)] }),
  ], (datos) => ir(proyecto.id, datos), () => ir(proyecto.id));
  const filtrado = Object.values(filtrosTareas).some(Boolean);
  const estrecha = matchMedia("(max-width: 600px)");
  const opcionesFiltro = el("details", { class: "gantt-filtros", open: !estrecha.matches || filtrado },
    el("summary", {}, "Filtros de tareas"), controles);
  const ajustarFiltros = () => { opcionesFiltro.open = !estrecha.matches || filtrado; };
  estrecha.addEventListener("change", ajustarFiltros, { signal: ctx.signal });
  const enlacesProyecto = el("div", { class: "acciones" },
    enlace(base + "/tareas", "Tareas del proyecto", "btn btn-outline-light", "list-check"),
    enlace(base + "/kanban", "Kanban del proyecto", "btn btn-outline-light", "kanban"));
  return el("div", { class: "pagina gantt-pagina" }, encabezado,
    panel(null, el("div", { class: "gantt-fila-controles" }, selector, opcionesFiltro), null, "gantt-controles"),
    panel(null, tareas.length ? cronograma(ctx, proyecto, tareas, directorio(personas), vista) :
      vacio(filtrado ? "Sin tareas para estos filtros" : "Sin tareas en el cronograma",
        filtrado ? "Cambia los filtros para ampliar la búsqueda." : "Aquí aparecerán las tareas que puedas consultar en este proyecto.", "calendar3"),
    null, "gantt-panel"),
    paginacion.total > 0 && paginar(paginacion, (pagina) => ir(proyecto.id, { ...filtrosTareas, pagina })), enlacesProyecto);
}
