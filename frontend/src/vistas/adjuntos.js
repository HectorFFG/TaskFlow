import "../estilos/adjuntos.css";
import { api } from "../api/cliente.js";
import { avisar, boton, el, icono, instante, panel, vacio } from "../componentes/dom.js";
import { campo, dialogo } from "../componentes/formularios.js";

const formatoNumero = new Intl.NumberFormat("es-HN", { maximumFractionDigits: 1 });
const formatos = { "application/pdf": "PDF", "image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP" };
const esImagen = (fila) => fila.mime.startsWith("image/");
function tamano(bytes) {
  if (bytes < 1024) return bytes + " B";
  const mib = bytes >= 1024 ** 2;
  return formatoNumero.format(bytes / (mib ? 1024 ** 2 : 1024)) + (mib ? " MiB" : " KiB");
}

function mostrarImagen(ctx, fila, blob) {
  const url = URL.createObjectURL(blob);
  const origen = document.activeElement;
  const cerrar = boton("Cerrar vista previa", () => vista.close());
  const vista = el("dialog", { class: "dialogo adjuntos-vista", "aria-labelledby": "adjunto-imagen-titulo" },
    el("header", {}, el("h2", { id: "adjunto-imagen-titulo" }, fila.nombre)),
    el("img", { src: url, alt: fila.nombre }), el("div", { class: "acciones" }, cerrar));
  const cerrarAlSalir = () => vista.close();
  vista.addEventListener("close", () => {
    ctx.signal.removeEventListener("abort", cerrarAlSalir);
    URL.revokeObjectURL(url);
    vista.remove();
    if (origen?.isConnected) origen.focus();
  }, { once: true });
  ctx.signal.addEventListener("abort", cerrarAlSalir, { once: true });
  document.body.append(vista);
  vista.showModal();
}

function descargar(fila, blob) {
  const url = URL.createObjectURL(blob);
  const enlace = el("a", { href: url, download: fila.nombre });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function quitar(ctx, url, fila) {
  dialogo({ titulo: "Eliminar adjunto", descripcion: `«${fila.nombre}» saldrá de la tarea.`,
    peligro: true, accion: "Eliminar adjunto", enviar: () => api(url, { method: "DELETE" }),
    alCompletar: () => { avisar("Adjunto eliminado."); ctx.recargar(); },
  });
}

function formularioCarga(ctx, ruta, limites) {
  const selector = campo("archivos", "Seleccionar archivos", { tipo: "file", required: true, multiple: true,
    accept: ".pdf,.png,.jpg,.jpeg,.webp", ayuda: `PDF, PNG, JPEG o WEBP. Hasta ${limites.maxArchivos} archivos por carga y ${tamano(limites.maxArchivo)} por archivo.` });
  const entrada = selector.querySelector("input");
  entrada.removeAttribute("value");
  const enviar = el("button", { type: "submit", class: "btn btn-primary" }, icono("upload"), "Cargar archivos");
  const estado = el("div", { class: "adjuntos-estado", role: "status", hidden: true },
    el("progress", { "aria-label": "Progreso de carga" }), "Cargando archivos…");
  const error = el("p", { class: "alert alert-danger adjuntos-error", role: "alert", hidden: true });
  const nombreLote = el("p", { class: "texto-suave adjuntos-seleccion", hidden: true });
  const form = el("form", { class: "adjuntos-form", onsubmit: async (evento) => {
    evento.preventDefault();
    if (enviar.disabled) return;
    const elegidos = [...entrada.files];
    error.hidden = true;
    if (elegidos.length > limites.maxArchivos || elegidos.some((archivo) => archivo.size > limites.maxArchivo || archivo.size === 0)) {
      error.textContent = "Revisa la cantidad y el tamaño de los archivos seleccionados.";
      error.hidden = false;
      entrada.focus();
      return;
    }
    const datos = new FormData();
    for (const archivo of elegidos) datos.append("archivos", archivo);
    enviar.disabled = entrada.disabled = true;
    estado.hidden = false;
    try {
      const { datos: cargados } = await api(ruta, { method: "POST", datos, signal: ctx.signal });
      if (!ctx.signal.aborted) { avisar(cargados.length === 1 ? "Archivo cargado." : "Archivos cargados."); ctx.recargar(); }
    } catch (fallo) {
      if (ctx.signal.aborted) return;
      error.textContent = fallo.message;
      error.hidden = false;
    } finally {
      enviar.disabled = entrada.disabled = false;
      estado.hidden = true;
    }
  } }, selector, enviar, nombreLote, estado, error);
  entrada.addEventListener("change", () => {
    const seleccionados = [...entrada.files];
    nombreLote.hidden = !seleccionados.length;
    nombreLote.textContent = seleccionados.map((archivo) => `${archivo.name} (${tamano(archivo.size)})`).join(", ");
    error.hidden = true;
  });
  return form;
}

function filaAdjunto(ctx, ruta, fila, { activa, gestiona }) {
  const url = ruta + "/" + fila.id;
  const titulo = "adjunto-" + fila.id;
  function accion(rotulo, sufijo, simbolo, abrir) {
    const control = boton(rotulo, async () => {
      control.disabled = true;
      control.setAttribute("aria-busy", "true");
      try {
        const blob = await api(url + sufijo, { contenido: fila.mime, signal: ctx.signal });
        if (!ctx.signal.aborted) abrir(fila, blob);
      } catch (fallo) {
        if (!ctx.signal.aborted) avisar(fallo.message, "error");
      } finally {
        control.disabled = false;
        control.removeAttribute("aria-busy");
      }
    }, { clase: "btn btn-sm btn-outline-light", simbolo });
    return control;
  }
  return el("li", { class: "adjuntos-fila", "aria-labelledby": titulo },
    el("div", { class: "adjuntos-meta" }, icono(esImagen(fila) ? "file-earmark-image" : "file-earmark-pdf"),
      el("div", {}, el("strong", { id: titulo }, fila.nombre),
        el("small", {}, [formatos[fila.mime], tamano(fila.bytes), fila.autor.nombre, instante(fila.creadoEn)].join(" · ")))),
    el("div", { class: "acciones", role: "group", "aria-label": fila.nombre },
      esImagen(fila) && accion("Vista previa", "/vista", "eye", (archivo, blob) => mostrarImagen(ctx, archivo, blob)),
      accion("Descargar", "/descarga", "download", descargar),
      activa && (gestiona || fila.autor.id === ctx.usuario.id) && boton("Eliminar", () => quitar(ctx, url, fila), {
        clase: "btn btn-sm btn-outline-light", simbolo: "trash",
      })));
}

export function listaAdjuntos(ctx, rutaTarea, { archivos, limites }, permisos) {
  const ruta = rutaTarea + "/adjuntos";
  return panel("Archivos adjuntos", el("div", { class: "adjuntos" },
    permisos.activa && formularioCarga(ctx, ruta, limites),
    archivos.length ? el("ul", { class: "adjuntos-lista", role: "list", "aria-label": "Adjuntos de la tarea" },
      archivos.map((fila) => filaAdjunto(ctx, ruta, fila, permisos))) : vacio("Sin archivos adjuntos", null, "paperclip")));
}
