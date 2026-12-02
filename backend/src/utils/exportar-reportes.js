import { createRequire } from "node:module";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { metricasReporte } from "../config/reportes.js";

const resolve = createRequire(import.meta.url).resolve;
const regular = resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf");
const negrita = resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf");
const hora = new Intl.DateTimeFormat("es-HN", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Tegucigalpa" });
const fecha = new Intl.DateTimeFormat("es-HN", { dateStyle: "medium", timeZone: "UTC" });
const oscuro = "#152641";
const azul = "#284FA9";
const gris = "#405777";
const etiquetaFiltro = { proyecto: "Proyecto", equipo: "Equipo", responsable: "Responsable", estado: "Estado" };
const formatoFecha = (valor) => valor && fecha.format(new Date(valor + "T00:00:00Z"));

function lineaFiltros(filtros) {
  const { desde, hasta } = filtros;
  const partes = Object.entries(etiquetaFiltro).map(([id, etiqueta]) => etiqueta + " " + filtros[id]);
  partes.push(desde ? "Vencimientos del " + formatoFecha(desde) + " al " + formatoFecha(hasta) : "Sin rango de vencimiento");
  return partes.join("  |  ");
}

function celda(valor, tipo) {
  if (valor === null) return "-";
  if (tipo === "porcentaje") return valor + " %";
  if (tipo === "fecha") return formatoFecha(valor);
  return String(valor);
}

export function exportarPdf(reporte) {
  const doc = new PDFDocument({
    size: "A4", layout: "landscape", margin: 36, compress: true,
    info: { Title: reporte.titulo, Author: "TaskFlow", Subject: "Seguimiento de proyectos y tareas" },
  });
  return new Promise((resolver, rechazar) => {
    const partes = [];
    doc.on("data", (parte) => partes.push(parte));
    doc.once("end", () => resolver(Buffer.concat(partes)));
    doc.once("error", rechazar);

    const m = 36;
    const ancho = doc.page.width - 2 * m;
    const bordeInferior = doc.page.height - 66;
    const peso = reporte.columnas.reduce((suma, col) => suma + col.ancho, 0);
    doc.font(negrita).fontSize(8.5);
    const minimos = reporte.columnas.map((col) => Math.max(32, doc.widthOfString(col.titulo) + 13));
    const libre = ancho - minimos.reduce((suma, valor) => suma + valor, 0);
    const anchos = reporte.columnas.map((col, i) => minimos[i] + libre * col.ancho / peso);
    const alineacion = (col) => ["entero", "porcentaje"].includes(col.tipo) ? "right" : "left";
    let pagina = 1;
    let y;

    function fila(valores, cabecera, indice = 0, dibujar = true) {
      doc.font(cabecera ? negrita : regular).fontSize(cabecera ? 8.5 : 8.2);
      const opciones = (i) => ({ width: anchos[i] - 12, align: alineacion(reporte.columnas[i]), lineGap: 1 });
      const alto = Math.max(...valores.map((texto, i) => doc.heightOfString(texto, opciones(i)))) + 12;
      if (!dibujar) return alto;
      doc.fillColor(cabecera ? oscuro : indice % 2 ? "#F1F5FD" : "#FFFFFF").rect(m, y, ancho, alto).fill();
      doc.fillColor(cabecera ? "#FFFFFF" : oscuro);
      let x = m;
      valores.forEach((texto, i) => {
        doc.text(texto, x + 6, y + 6, opciones(i));
        x += anchos[i];
      });
      doc.moveTo(m, y + alto).lineTo(m + ancho, y + alto).lineWidth(0.45).strokeColor("#C9D6E7").stroke();
      y += alto;
      return alto;
    }

    function iniciarPagina() {
      doc.rect(0, 0, doc.page.width, 6).fill(azul);
      doc.font(negrita).fontSize(11).fillColor(azul).text("TaskFlow", m, 28, { lineBreak: false });
      doc.font(regular).fontSize(8.5).fillColor(gris).text(hora.format(new Date(reporte.generadoEn)) + " · Honduras",
        m, 28, { align: "right", width: ancho, lineBreak: false });
      doc.font(negrita).fontSize(22).fillColor(oscuro).text(reporte.titulo, m, 51, { width: ancho });
      doc.font(regular).fontSize(8.5).fillColor(gris).text(lineaFiltros(reporte.filtros), m, doc.y + 8, { width: ancho, lineGap: 2 });
      if (pagina === 1) {
        const cifras = metricasReporte.map(([id, titulo]) =>
          titulo + " " + celda(reporte.resumen[id], id === "avance" ? "porcentaje" : "entero"));
        doc.font(negrita).fillColor(oscuro).text(cifras.join("  ·  "), m, doc.y + 10, { width: ancho, lineGap: 2 });
      }
      y = doc.y + 14;
      doc.moveTo(m, doc.page.height - 48).lineTo(m + ancho, doc.page.height - 48).lineWidth(0.5).strokeColor("#C9D6E7").stroke();
      doc.font(regular).fontSize(8).fillColor(gris).text("TaskFlow · " + reporte.filas.length + " filas",
        m, doc.page.height - 45, { lineBreak: false });
      const folio = "Página " + pagina;
      doc.text(folio, m + ancho - doc.widthOfString(folio), doc.page.height - 45, { lineBreak: false });
      fila(reporte.columnas.map((col) => col.titulo), true);
    }

    iniciarPagina();
    for (const [indice, registro] of reporte.filas.entries()) {
      const valores = reporte.columnas.map((col) => celda(registro[col.clave], col.tipo));
      if (y + fila(valores, false, indice, false) > bordeInferior) {
        pagina++;
        doc.addPage();
        iniciarPagina();
      }
      fila(valores, false, indice);
    }
    if (!reporte.filas.length) {
      doc.font(regular).fontSize(11).fillColor(gris).text("Sin resultados para los filtros aplicados.", m + 8, y + 14);
    }
    doc.end();
  });
}

function encabezado(hoja) {
  const fila = hoja.getRow(1);
  fila.height = 23;
  fila.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: "FFFFFFFF" } };
    celda.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF152641" } };
    celda.alignment = { vertical: "middle", wrapText: true };
  });
}

export async function exportarExcel(reporte) {
  const libro = new ExcelJS.Workbook();
  libro.creator = "TaskFlow";
  libro.title = reporte.titulo;
  libro.created = new Date(reporte.generadoEn);
  const resumen = libro.addWorksheet("Resumen");
  resumen.columns = [{ header: "TaskFlow", width: 32 }, { header: reporte.titulo, width: 48 }];
  resumen.addRow(["Generado (Honduras)", hora.format(libro.created)]);
  for (const [id, texto] of Object.entries(etiquetaFiltro)) resumen.addRow([texto, reporte.filtros[id]]);
  for (const [id, texto] of [["desde", "Vencimientos desde"], ["hasta", "Vencimientos hasta"]]) {
    const valor = reporte.filtros[id];
    const r = resumen.addRow([texto, valor ? new Date(valor + "T00:00:00Z") : null]);
    r.getCell(2).numFmt = "dd/mm/yyyy";
  }
  resumen.addRow(["Filas autorizadas", reporte.filas.length]);
  for (const [id, texto] of metricasReporte) {
    const valor = reporte.resumen[id];
    const r = resumen.addRow([texto, id === "avance" ? valor / 100 : valor]);
    if (id === "avance") r.getCell(2).numFmt = "0.00%";
  }
  encabezado(resumen);

  const datos = libro.addWorksheet("Datos", { views: [{ state: "frozen", ySplit: 1 }] });
  datos.columns = reporte.columnas.map((col) => ({ header: col.titulo, width: col.ancho + 2 }));
  for (const [i, col] of reporte.columnas.entries()) {
    datos.getColumn(i + 1).alignment = { vertical: "middle", wrapText: col.tipo === "texto" };
    if (col.tipo === "fecha") datos.getColumn(i + 1).numFmt = "dd/mm/yyyy";
    if (col.tipo === "porcentaje") datos.getColumn(i + 1).numFmt = "0.00%";
  }
  for (const fila of reporte.filas) {
    // ExcelJS almacena las cadenas como texto, incluso cuando comienzan por un signo igual.
    datos.addRow(reporte.columnas.map(({ clave, tipo }) => {
      const valor = fila[clave];
      if (valor === null) return null;
      if (tipo === "fecha") return new Date(valor + "T00:00:00Z");
      if (tipo === "porcentaje") return valor / 100;
      return tipo === "entero" ? valor : String(valor);
    }));
  }
  datos.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(datos.rowCount, 1), column: reporte.columnas.length } };
  encabezado(datos);
  return Buffer.from(await libro.xlsx.writeBuffer());
}
