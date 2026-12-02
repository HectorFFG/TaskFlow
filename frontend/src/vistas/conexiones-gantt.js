import { el } from "../componentes/dom.js";

const espacio = "http://www.w3.org/2000/svg";
const limite = 20;

function svgElemento(nombre, atributos) {
  const nodo = document.createElementNS(espacio, nombre);
  for (const [clave, valor] of Object.entries(atributos)) nodo.setAttribute(clave, valor);
  return nodo;
}

export function conexionesGantt(matriz, tareas, signal) {
  const relaciones = tareas.flatMap((tarea) => (tarea.dependencias?.predecesoras ?? []).map((predecesora) => ({
    desde: predecesora.id, hacia: tarea.id, pendiente: predecesora.estado !== "finalizado",
  })));
  if (!relaciones.length) return { controles: null, actualizar() {} };

  const flechas = svgElemento("svg", { class: "gantt-conexiones", "aria-hidden": "true" });
  const control = el("input", { type: "checkbox", class: "form-check-input", checked: true });
  const estado = el("small", { class: "texto-suave", role: "status" });
  let enCuadro;

  function trazar() {
    flechas.replaceChildren();
    if (!control.checked) { estado.textContent = ""; return; }
    const origen = matriz.getBoundingClientRect();
    const barras = new Map([...matriz.querySelectorAll(".gantt-barra")].map((barra) =>
      [barra.closest(".gantt-fila").dataset.tarea, barra.getBoundingClientRect()]));
    const visibles = relaciones.filter(({ desde, hacia }) => barras.has(desde) && barras.has(hacia));
    const dibujos = visibles.slice(0, limite);
    flechas.setAttribute("viewBox", `0 0 ${origen.width} ${origen.height}`);
    const definiciones = svgElemento("defs", {});
    for (const [id, clase] of [["gantt-flecha-cumplida", ""], ["gantt-flecha-pendiente", "gantt-flecha-pendiente"]]) {
      const punta = svgElemento("marker", { id, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 5, markerHeight: 5, orient: "auto" });
      punta.append(svgElemento("path", { d: "M0 0 L8 4 L0 8 Z", class: "gantt-punta " + clase }));
      definiciones.append(punta);
    }
    flechas.append(definiciones);
    for (const { desde, hacia, pendiente } of dibujos) {
      const a = barras.get(desde);
      const b = barras.get(hacia);
      const x1 = a.right - origen.left;
      const x2 = b.left - origen.left;
      const y1 = a.top + a.height / 2 - origen.top;
      const y2 = b.top + b.height / 2 - origen.top;
      const curva = Math.min(30, Math.max(8, Math.abs(x2 - x1) / 2));
      flechas.append(svgElemento("path", {
        d: `M${x1},${y1} C${x1 + curva},${y1} ${x2 - curva},${y2} ${x2},${y2}`,
        class: "gantt-conexion" + (pendiente ? " gantt-flecha-pendiente" : ""),
        "marker-end": pendiente ? "url(#gantt-flecha-pendiente)" : "url(#gantt-flecha-cumplida)",
      }));
    }
    estado.textContent = visibles.length > limite ? `${limite} de ${visibles.length} conexiones visibles.` :
      dibujos.length ? `${dibujos.length} ${dibujos.length === 1 ? "conexión visible" : "conexiones visibles"}.` : "Sin conexiones en este tramo.";
  }

  function actualizar() {
    if (flechas.parentElement !== matriz) matriz.append(flechas);
    cancelAnimationFrame(enCuadro);
    enCuadro = requestAnimationFrame(trazar);
  }

  const observador = new ResizeObserver(actualizar);
  observador.observe(matriz);
  control.addEventListener("change", actualizar);
  signal.addEventListener("abort", () => { observador.disconnect(); cancelAnimationFrame(enCuadro); }, { once: true });
  return { actualizar, controles: el("div", { class: "gantt-conexiones-control" }, el("label", {}, control, " Mostrar conexiones"), estado) };
}
