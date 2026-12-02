export function el(tag, atributos = {}, ...hijos) {
  const nodo = document.createElement(tag);
  for (const [nombre, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (nombre.startsWith("on") && typeof valor === "function") {
      nodo.addEventListener(nombre.slice(2).toLowerCase(), valor);
    } else {
      nodo.setAttribute(nombre, valor === true ? "" : String(valor));
    }
  }
  nodo.append(...hijos.flat(Infinity).filter((hijo) => hijo !== null && hijo !== undefined && hijo !== false));
  return nodo;
}

export const icono = (nombre, clase = "") => el("i", { class: "bi bi-" + nombre + " " + clase, "aria-hidden": "true" });
export const enlace = (ruta, texto, clase, simbolo) => el("a", { href: "#" + ruta, class: clase },
  simbolo && icono(simbolo), texto);
export const boton = (texto, accion, { clase = "btn btn-outline-light", simbolo, disabled } = {}) =>
  el("button", { class: clase, type: "button", onclick: accion, disabled }, simbolo && icono(simbolo), texto);

export function etiqueta(texto, clase = "neutra", simbolo) {
  return el("span", { class: "pildora " + clase }, simbolo && icono(simbolo), texto);
}

export function vacio(titulo, texto, simbolo = "inbox") {
  return el("div", { class: "vacio" }, icono(simbolo), el("strong", {}, titulo), texto && el("p", {}, texto));
}

export function panel(titulo, contenido, acciones, clase = "") {
  return el("section", { class: "panel " + clase },
    titulo && el("div", { class: "panel-cabecera" }, el("h2", {}, titulo), acciones), contenido);
}

export function cabecera(titulo, texto, acciones) {
  return el("header", { class: "cabecera-vista" }, el("div", {}, el("h1", { tabindex: "-1" }, titulo),
    texto && el("p", {}, texto)), acciones && el("div", { class: "acciones" }, acciones));
}

export function tabla(titulo, columnas, filas, textoVacio = "No hay resultados para esta vista.") {
  if (!filas.length) return vacio("Sin resultados", textoVacio);
  return el("div", { class: "table-responsive tabla-scroll", tabindex: "0", role: "region", "aria-label": titulo },
    el("table", { class: "table tabla mb-0" },
      el("thead", {}, el("tr", {}, columnas.map((nombre) => el("th", { scope: "col" }, nombre)))),
      el("tbody", {}, filas.map((fila) => el("tr", {}, fila.map((dato) => el("td", {}, dato ?? "—")))))));
}

export function paginar(info, ir) {
  if (!info) return null;
  const { pagina, total, totalPaginas } = info;
  return el("div", { class: "paginacion" },
    el("span", {}, total + (total === 1 ? " resultado" : " resultados") + (totalPaginas ? " · Página " + pagina + " de " + totalPaginas : "")),
    el("div", { class: "acciones" },
      boton("Anterior", () => ir(pagina - 1), { disabled: pagina <= 1, simbolo: "chevron-left" }),
      boton("Siguiente", () => ir(pagina + 1), { disabled: pagina >= totalPaginas })));
}

let temporizador;
export function avisar(mensaje, tipo = "exito") {
  const destino = document.querySelector("#avisos");
  clearTimeout(temporizador);
  destino.replaceChildren(el("div", { class: "aviso " + tipo }, icono(tipo === "error" ? "exclamation-circle" : "check-circle"),
    el("span", {}, mensaje), boton("Cerrar", () => destino.replaceChildren(), { clase: "btn btn-sm btn-link" })));
  temporizador = setTimeout(() => destino.replaceChildren(), 6500);
}

const formatoDia = new Intl.DateTimeFormat("es-HN", { dateStyle: "medium", timeZone: "UTC" });
const formatoInstante = new Intl.DateTimeFormat("es-HN", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Tegucigalpa" });
export const fecha = (valor) => valor ? formatoDia.format(new Date(valor + "T12:00:00Z")) : "Sin fecha";
export const instante = (valor) => valor ? formatoInstante.format(new Date(valor)) : "—";
export const iniciales = (nombre = "") => nombre.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
