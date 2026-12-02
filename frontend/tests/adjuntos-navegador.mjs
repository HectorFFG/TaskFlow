import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pdfPrueba, pngPrueba } from "../../backend/tests/archivos-ficticios.js";

const boton = (pagina, nombre) => pagina.getByRole("button", { name: nombre, exact: true });
const link = (pagina, nombre) => pagina.getByRole("link", { name: nombre, exact: true });
const visible = (elemento) => elemento.waitFor({ state: "visible" });
const fila = (pagina, nombre) => pagina.getByRole("listitem", { name: nombre, exact: true });

export async function verificarAdjuntos({ lider, colab, base, paso, accesibilidad, guardar }) {
  const proyecto = "/proyectos/20000000-0000-4000-8000-000000000001";
  const tarea = proyecto + "/tareas/50000000-0000-4000-8000-000000000002";
  await lider.goto(base + "#" + tarea);
  await visible(lider.getByText("Sin archivos adjuntos", { exact: true }));
  await visible(lider.getByRole("heading", { name: "Subtareas", exact: true }));
  const pdf = await pdfPrueba();
  const archivo = (name, mimeType, buffer) => ({ name, mimeType, buffer });
  const png = archivo("Imagen de prueba.png", "image/png", pngPrueba);
  const documento = archivo("Ficha de coordinación.pdf", "application/pdf", pdf);
  const selector = lider.getByLabel("Seleccionar archivos", { exact: true });
  await selector.setInputFiles([png, documento, { ...png, name: "Imagen dos.png" }, { ...png, name: "Imagen tres.png" }]);
  await boton(lider, "Cargar archivos").click();
  await visible(lider.getByText("Revisa la cantidad y el tamaño de los archivos seleccionados.", { exact: true }));
  await selector.setInputFiles([png, documento]);
  await boton(lider, "Cargar archivos").click();
  await visible(fila(lider, documento.name));
  await visible(fila(lider, png.name).getByText(/Elena Demo/));

  const otrasImagenes = await lider.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 12;
    canvas.height = 8;
    canvas.getContext("2d").fillRect(0, 0, 12, 8);
    return ["image/jpeg", "image/webp"].map((tipo) => canvas.toDataURL(tipo).split(",")[1]);
  });
  await selector.setInputFiles([
    archivo("Tarjeta.jpg", "image/jpeg", Buffer.from(otrasImagenes[0], "base64")),
    archivo("Tarjeta.webp", "image/webp", Buffer.from(otrasImagenes[1], "base64")),
  ]);
  await boton(lider, "Cargar archivos").click();
  await visible(fila(lider, "Tarjeta.webp"));
  await visible(fila(lider, "Tarjeta.jpg"));
  await boton(fila(lider, png.name), "Vista previa").click();
  const vista = lider.getByRole("dialog");
  await visible(vista.getByRole("img", { name: png.name }));
  assert.equal(await vista.getByRole("img").evaluate((img) => img.decode().then(() => img.naturalWidth)), 12);
  await boton(vista, "Cerrar vista previa").click();
  const descarga = lider.waitForEvent("download");
  await boton(fila(lider, documento.name), "Descargar").click();
  const resultado = await descarga;
  assert.equal(resultado.suggestedFilename(), documento.name);
  assert.deepEqual(await readFile(await resultado.path()), pdf);
  await accesibilidad(lider, "adjuntos-escritorio");
  await guardar(lider, "20-adjuntos-escritorio");
  paso("Carga PDF, PNG, JPEG y WEBP, comprueba el límite de lote y descarga el PDF con sus bytes originales");

  await colab.setViewportSize({ width: 390, height: 844 });
  await colab.goto(base + "#" + tarea);
  await visible(fila(colab, png.name));
  assert.equal(await boton(fila(colab, png.name), "Eliminar").count(), 0);
  assert.equal(await boton(colab, "Cargar archivos").count(), 1);
  assert.ok(await colab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await accesibilidad(colab, "adjuntos-movil");
  await guardar(colab, "21-adjuntos-movil");
  await boton(fila(lider, "Tarjeta.jpg"), "Eliminar").click();
  await boton(vista, "Cancelar").click();
  await visible(fila(lider, "Tarjeta.jpg"));
  await boton(fila(lider, "Tarjeta.jpg"), "Eliminar").click();
  await boton(vista, "Eliminar adjunto").click();
  await fila(lider, "Tarjeta.jpg").waitFor({ state: "detached" });
  await link(lider.getByRole("navigation", { name: "Secciones del proyecto" }), "Kanban").click();
  await visible(lider.locator(`.tarjeta-kanban[data-tarea="${tarea.split("/").at(-1)}"]`).getByText("3 adjuntos", { exact: true }));
  await colab.goto(base + "#/inicio");
  await visible(boton(colab, "Actualizar estadísticas"));
  paso("Los adjuntos conviven con subtareas, respetan permisos en móvil y actualizan el conteo de Kanban");
}
