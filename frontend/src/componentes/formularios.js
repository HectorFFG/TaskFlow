import { el, boton } from "./dom.js";

let contador = 0;
export const opcion = (value, texto) => ({ value, texto });

export function campo(nombre, texto, opciones = {}) {
  const { tipo = "text", valor = "", lista, ayuda, ...attrs } = opciones;
  const id = "campo-" + ++contador;
  const errorId = id + "-error";
  const base = { id, name: nombre, "aria-describedby": [ayuda && id + "-ayuda", errorId].filter(Boolean).join(" "), ...attrs };
  let control;
  if (lista) {
    control = el("select", { class: "form-select", ...base },
      lista.map(({ value, texto: rotulo }) => el("option", { value, selected: String(valor) === String(value) }, rotulo)));
  } else if (tipo === "textarea") {
    control = el("textarea", { class: "form-control", rows: 3, ...base }, valor ?? "");
  } else {
    control = el("input", { class: "form-control", type: tipo, value: valor ?? "", ...base });
  }
  return el("div", { class: "campo" }, el("label", { for: id }, texto), control,
    ayuda && el("div", { class: "ayuda", id: id + "-ayuda" }, ayuda),
    el("div", { class: "invalid-feedback", id: errorId }));
}

export const valores = (form) => Object.fromEntries(new FormData(form));
export const texto = (valor) => valor.trim() || null;

export function errores(form, error, resumen) {
  for (const control of form.querySelectorAll(".is-invalid")) {
    control.classList.remove("is-invalid");
    control.removeAttribute("aria-invalid");
    control.parentElement.querySelector(".invalid-feedback").textContent = "";
  }
  resumen.textContent = error?.message ?? "";
  resumen.hidden = !error;
  for (const fallo of error?.campos ?? []) {
    const control = form.elements.namedItem(fallo.campo);
    if (control instanceof HTMLElement) {
      control.classList.add("is-invalid");
      control.setAttribute("aria-invalid", "true");
      control.parentElement.querySelector(".invalid-feedback").textContent = fallo.mensaje;
    }
  }
  if (error) (form.querySelector(".is-invalid") ?? resumen).focus();
}

export function filtros(campos, alAplicar, limpiar) {
  const form = el("form", { class: "filtros", role: "search", onsubmit: (evento) => {
    evento.preventDefault();
    alAplicar(valores(form));
  } }, campos, el("div", { class: "acciones" },
    el("button", { class: "btn btn-outline-light", type: "submit" }, "Aplicar"),
    limpiar && boton("Limpiar", limpiar, { clase: "btn btn-link" })));
  return form;
}

export function dialogo({ titulo, descripcion, campos = [], enviar, accion = "Guardar cambios", alCompletar, peligro = false }) {
  const origen = document.activeElement;
  const alerta = el("div", { class: "alert alert-danger", tabindex: "-1", role: "alert", hidden: true });
  const confirmar = el("button", { class: peligro ? "btn btn-danger" : "btn btn-primary", type: "submit" }, accion);
  const cancelar = boton("Cancelar", () => dialog.close());
  const formulario = el("form", { class: "formulario-dialogo" },
    descripcion && el("p", { class: "texto-suave" }, descripcion), alerta,
    el("div", { class: "form-grid" }, campos), el("div", { class: "acciones pie-dialogo" }, cancelar, confirmar));
  const id = "dialogo-" + ++contador;
  const dialog = el("dialog", { class: "dialogo", "aria-labelledby": id },
    el("header", {}, el("h2", { id }, titulo)), formulario);
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (confirmar.disabled) return;
    errores(formulario, null, alerta);
    confirmar.disabled = cancelar.disabled = true;
    confirmar.textContent = "Guardando…";
    try {
      const resultado = await enviar(valores(formulario));
      dialog.close();
      alCompletar?.(resultado);
    } catch (error) {
      if (dialog.open) {
        errores(formulario, error, alerta);
        if (error.estado === 409 && error.codigo === "VERSION_DESACTUALIZADA") {
          alerta.append(" ", boton("Actualizar vista", () => {
            dialog.close();
            window.dispatchEvent(new Event("taskflow:recargar"));
          }, { clase: "btn btn-sm btn-link" }));
        }
      }
    } finally {
      confirmar.disabled = cancelar.disabled = false;
      confirmar.textContent = accion;
    }
  });
  dialog.addEventListener("cancel", (evento) => { if (confirmar.disabled) evento.preventDefault(); });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (origen?.isConnected) origen.focus();
  });
  document.body.append(dialog);
  dialog.showModal();
}
