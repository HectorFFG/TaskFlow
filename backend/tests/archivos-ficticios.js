import PDFDocument from "pdfkit";

export const pngPrueba = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAYAAADN5B7xAAAAJElEQVR4AeyQsQ0AAAjCGv//WeUD2Elga5cOsMklPO+vgtPqAAAA//8XPvrJAAAABklEQVQDACcnDAVqWhcPAAAAAElFTkSuQmCC", "base64");

export function pdfPrueba() {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument();
    const fragmentos = [];
    pdf.on("data", (fragmento) => fragmentos.push(fragmento));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(Buffer.concat(fragmentos)));
    pdf.text("Documento sintético para las pruebas de TaskFlow.");
    pdf.end();
  });
}
