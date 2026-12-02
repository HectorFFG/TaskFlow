import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import "./estilos/taskflow.css";
import "./estilos/tema-claro.css";
import { consulta, limpiarSesion, observarExpiracion, usuarioActual } from "./api/cliente.js";
import { boton, el, enlace, icono, iniciales, vacio } from "./componentes/dom.js";
import { rolAdmin, roles } from "./dominio.js";
import { acceso, cerrarSesion, marca, perfil } from "./vistas/sesion.js";
import { usuarios } from "./vistas/usuarios.js";
import { listaProyectos, detalleProyecto } from "./vistas/proyectos.js";
import { listaEquipos, detalleEquipo } from "./vistas/equipos.js";
import { listaTareas, detalleTarea } from "./vistas/tareas.js";
import { kanban } from "./vistas/kanban.js";
import { actividad, calendario, notificaciones, auditoria } from "./vistas/personal.js";
import { activarTemaGuardado, cambiarTema, etiquetaTema } from "./tema.js";
const estadisticas = async (ctx) => (await import("./vistas/estadisticas.js")).estadisticas(ctx);
const vistaReportes = async (ctx) => (await import("./vistas/reportes.js")).vistaReportes(ctx);
const gantt = async (ctx) => (await import("./vistas/gantt.js")).gantt(ctx);

const root = document.querySelector("#aplicacion");
const pantallaEstrecha = matchMedia("(max-width: 991px)");
const modulos = [
  ["Inicio", "grid-1x2", "/inicio"], ["Proyectos", "folder2-open", "/proyectos"],
  ["Mi actividad", "person-workspace", "/actividad"], ["Calendario", "calendar3", "/calendario"],
  ["Gantt", "bar-chart-steps", "/gantt"],
  ["Notificaciones", "bell", "/notificaciones"], ["Usuarios", "people", "/usuarios", true],
  ["Reportes", "file-earmark-bar-graph", "/reportes", "reportes"],
  ["Bitácora", "journal-text", "/bitacora", true],
];
const uuid = "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})";
const proyecto = "/proyectos/" + uuid;
const rutas = [
  [/^\/inicio$/, estadisticas], [/^\/proyectos$/, listaProyectos],
  [new RegExp("^" + proyecto + "$"), detalleProyecto],
  [new RegExp("^" + proyecto + "/equipos$"), listaEquipos],
  [new RegExp("^" + proyecto + "/equipos/" + uuid + "$"), detalleEquipo],
  [new RegExp("^" + proyecto + "/tareas$"), listaTareas],
  [new RegExp("^" + proyecto + "/tareas/" + uuid + "$"), detalleTarea],
  [new RegExp("^" + proyecto + "/kanban$"), kanban],
  [new RegExp("^" + proyecto + "/dashboard$"), estadisticas],
  [new RegExp("^" + proyecto + "/bitacora$"), auditoria],
  [/^\/actividad$/, actividad], [/^\/calendario$/, calendario],
  [/^\/gantt$/, gantt],
  [/^\/notificaciones$/, notificaciones], [/^\/perfil$/, perfil],
  [/^\/usuarios$/, usuarios, true], [/^\/bitacora$/, auditoria, true],
  [/^\/reportes$/, vistaReportes, "reportes"],
];

function permitido(usuario, permiso) {
  return permiso === "reportes" ? usuario.rol !== "colaborador" : !permiso || rolAdmin(usuario);
}

let solicitud;
let limpiarVista;
let zona;
let nav;
let tituloBarra;
let alternarMenu;

function interrumpir() {
  solicitud?.abort();
  limpiarVista?.();
  limpiarVista = null;
}

function salir(mensaje) {
  interrumpir();
  limpiarSesion();
  zona = null;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  root.replaceChildren(acceso(entrar, mensaje));
  document.title = "Iniciar sesión | TaskFlow";
  if (mensaje) root.querySelector('[role="alert"]')?.focus();
}

function entrar() {
  const usuario = usuarioActual();
  nav = el("nav", { class: "menu", "aria-label": "Navegación principal", id: "menu-principal" });
  const cerrarMenu = boton("Cerrar menú", () => alternarMenu(false, { devolverFoco: true }), { clase: "btn btn-outline-light menu-cerrar", simbolo: "x-lg" });
  const lateral = el("aside", { class: "lateral" }, el("div", { class: "lateral-marca" }, enlace("/inicio", marca(), "marca-enlace"), cerrarMenu), nav,
    el("div", { class: "lateral-pie" }, icono("shield-check"), roles[usuario.rol]));
  const fondo = boton("Cerrar menú", () => alternarMenu(false), { clase: "velo-menu" });
  fondo.tabIndex = -1;
  fondo.setAttribute("aria-hidden", "true");
  const abrir = boton("Menú", () => alternarMenu(!cuerpo.classList.contains("menu-abierto")), { clase: "btn btn-outline-light menu-toggle", simbolo: "list" });
  abrir.setAttribute("aria-controls", "menu-principal");
  abrir.setAttribute("aria-expanded", "false");
  alternarMenu = (abierto, { devolverFoco = false } = {}) => {
    const activo = abierto && pantallaEstrecha.matches;
    cuerpo.classList.toggle("menu-abierto", activo);
    abrir.setAttribute("aria-expanded", String(activo));
    espacio.inert = activo;
    if (activo) cerrarMenu.focus();
    else if (devolverFoco) abrir.focus();
  };
  tituloBarra = el("span", { class: "ubicacion" });
  const tema = boton(etiquetaTema(), () => {
    cambiarTema();
    tema.replaceChildren(icono("circle-half"), etiquetaTema());
  }, { clase: "menu-link", simbolo: "circle-half" });
  const cuenta = el("details", { class: "cuenta" }, el("summary", {}, el("span", { class: "avatar" }, iniciales(usuario.nombre)),
    el("span", { class: "cuenta-nombre" }, usuario.nombre), icono("chevron-down")),
    el("div", { class: "cuenta-menu" }, enlace("/perfil", "Mi perfil", "menu-link", "person"), tema,
      boton("Cerrar sesión", () => cerrarSesion(salir), { clase: "menu-link", simbolo: "box-arrow-right" })));
  zona = el("main", { id: "contenido", class: "contenido", tabindex: "-1" });
  const cuerpo = el("div", { class: "aplicacion" }, lateral, fondo, el("div", { class: "espacio" },
    el("header", { class: "barra" }, el("div", { class: "barra-contexto" }, abrir, tituloBarra),
      el("div", { class: "barra-cuenta" }, enlace("/notificaciones", el("span", { class: "visually-hidden" }, "Abrir notificaciones"), "icono-barra", "bell"), cuenta)),
    zona));
  cuerpo.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") return;
    if (cuenta.open) { cuenta.open = false; cuenta.querySelector("summary").focus(); }
  });
  cuenta.addEventListener("click", (evento) => { if (evento.target.closest("a")) cuenta.open = false; });
  cuerpo.addEventListener("click", (evento) => { if (!cuenta.contains(evento.target)) cuenta.open = false; });
  const espacio = cuerpo.querySelector(".espacio");
  root.replaceChildren(el("a", { class: "salto", href: "#contenido", onclick: (evento) => {
    evento.preventDefault();
    alternarMenu(false);
    zona.focus();
  } }, "Saltar al contenido"), cuerpo);
  navegar();
}

export function ir(ruta, filtros) {
  const hash = "#" + ruta + consulta(filtros);
  if (location.hash === hash) navegar();
  else location.hash = hash;
}

async function navegar() {
  const usuario = usuarioActual();
  if (!usuario || !zona) return;
  interrumpir();
  const controller = new AbortController();
  solicitud = controller;
  const [ruta, query] = (location.hash.slice(1) || "/inicio").split("?");
  const seleccion = modulos.find(([, , url]) => ruta === url || ruta.startsWith(url + "/"));
  tituloBarra.textContent = seleccion?.[0] ?? "Mi espacio";
  nav.replaceChildren(...modulos.filter(([, , , permiso]) => permitido(usuario, permiso)).map(([titulo, simbolo, url]) => {
    const item = enlace(url, titulo, "menu-link", simbolo);
    if (seleccion?.[2] === url) item.setAttribute("aria-current", "page");
    return item;
  }));
  alternarMenu(false);
  zona.setAttribute("aria-busy", "true");
  zona.replaceChildren(el("div", { class: "carga", role: "status" }, el("span", { class: "spinner-border spinner-border-sm", "aria-hidden": "true" }), "Cargando…"));
  try {
    for (const [patron, vista, permiso] of rutas) {
      const coincidencia = ruta.match(patron);
      if (!coincidencia) continue;
      if (!permitido(usuario, permiso)) throw Object.assign(new Error("Tu cuenta no tiene acceso a este módulo."), { estado: 403 });
      const ctx = {
        usuario, signal: controller.signal, ruta, ids: coincidencia.slice(1).map((id) => id.toLowerCase()),
        filtros: Object.fromEntries(new URLSearchParams(query)), ir, recargar: navegar, salir,
        limpiar: (fn) => { if (controller.signal.aborted) fn(); else limpiarVista = fn; },
      };
      const pantalla = await vista(ctx);
      if (!controller.signal.aborted) {
        zona.replaceChildren(pantalla);
        const h1 = pantalla.querySelector("h1");
        document.title = (h1?.textContent ?? "Inicio") + " | TaskFlow";
        h1?.focus({ preventScroll: true });
      }
      return;
    }
    throw Object.assign(new Error("Esta vista no está disponible."), { estado: 404 });
  } catch (error) {
    if (controller.signal.aborted) return;
    const titulo = error.estado === 403 ? "Acceso restringido" : error.estado === 404 ? "Vista no disponible" : "No se pudo cargar la vista";
    zona.replaceChildren(el("div", { class: "pagina error-pagina" },
      vacio(titulo, error.message, "exclamation-circle"),
      el("div", { class: "acciones" }, enlace("/inicio", "Ir a Inicio", "btn btn-outline-light"),
        ![403, 404].includes(error.estado) && boton("Reintentar", navegar, { clase: "btn btn-primary", simbolo: "arrow-clockwise" }))));
  } finally {
    if (!controller.signal.aborted) zona.removeAttribute("aria-busy");
  }
}

observarExpiracion(() => salir("Tu sesión terminó. Inicia sesión de nuevo para continuar."));
pantallaEstrecha.addEventListener("change", () => { if (zona) alternarMenu(false); });
document.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape" && root.querySelector(".menu-abierto")) alternarMenu(false, { devolverFoco: true });
});
window.addEventListener("hashchange", navegar);
window.addEventListener("taskflow:recargar", navegar);
activarTemaGuardado();
salir();
