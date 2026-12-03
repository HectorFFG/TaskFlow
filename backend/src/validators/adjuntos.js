import { extname } from "node:path";
import { idRuta } from "./trabajo.js";
import { resultadoValidacion } from "./entrada.js";
import { ErrorHttp } from "../utils/http.js";

export const tareaAdjuntos = [idRuta("proyectoId"), idRuta("tareaId"), resultadoValidacion];
export const unAdjunto = [idRuta("proyectoId"), idRuta("tareaId"), idRuta("adjuntoId"), resultadoValidacion];
const tipos = new Map([[".pdf", "application/pdf"], [".png", "image/png"], [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"], [".webp", "image/webp"]]);
const extensionesActivas = new Set(["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "mjs", "hta", "htm", "html", "svg", "svgz", "scr", "com", "jar", "dll", "lnk", "url", "sh"]);
const firmaPng = Buffer.from("89504e470d0a1a0a", "hex");
const finalPng = Buffer.from("0000000049454e44ae426082", "hex");
const iniciosJpeg = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const imagenAcotada = (ancho, alto) => ancho > 0 && alto > 0 && ancho * alto <= 24_000_000;

function coincidenBytes(buf, firma) {
  return buf.subarray(0, firma.length).equals(firma);
}

function jpegAcotado(buf) {
  let pos = 2;
  while (pos + 4 <= buf.length && buf[pos++] === 255) {
    while (buf[pos] === 255) pos++;
    const marcador = buf[pos++];
    if (marcador === 0xda || pos + 2 > buf.length) return false;
    const longitud = buf.readUInt16BE(pos);
    if (longitud < 2 || pos + longitud > buf.length) return false;
    if (iniciosJpeg.has(marcador)) {
      return longitud >= 8 && imagenAcotada(buf.readUInt16BE(pos + 5), buf.readUInt16BE(pos + 3));
    }
    pos += longitud;
  }
  return false;
}

function webpAcotado(buf) {
  const clase = buf.toString("ascii", 12, 16);
  const longitud = buf.readUInt32LE(16);
  if (longitud + 20 > buf.length) return false;
  if (clase === "VP8X" && longitud === 10) return imagenAcotada(buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1);
  if (clase === "VP8L" && longitud >= 5 && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    return imagenAcotada((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  return clase === "VP8 " && longitud >= 10 && buf.readUIntBE(23, 3) === 0x9d012a &&
    imagenAcotada(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff);
}

function firma(buf) {
  if (buf.length >= 14 && /^%PDF-[12]\.[0-9](?:\r|\n)/.test(buf.toString("ascii", 0, 10)) &&
      /%%EOF[\t\r\n ]*$/.test(buf.subarray(-1024).toString("latin1"))) return "application/pdf";
  if (buf.length >= 45 && coincidenBytes(buf, firmaPng) && buf.readUInt32BE(8) === 13 &&
      buf.toString("ascii", 12, 16) === "IHDR" && imagenAcotada(buf.readUInt32BE(16), buf.readUInt32BE(20)) &&
      buf.subarray(-finalPng.length).equals(finalPng)) return "image/png";
  if (buf.length >= 16 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255 &&
      buf.at(-2) === 255 && buf.at(-1) === 217 && jpegAcotado(buf)) return "image/jpeg";
  if (buf.length >= 20 && buf.toString("ascii", 0, 4) === "RIFF" && buf.readUInt32LE(4) + 8 === buf.length &&
      buf.toString("ascii", 8, 12) === "WEBP" && webpAcotado(buf)) return "image/webp";
  return null;
}

export function verificarArchivos(archivos, maxBytes) {
  if (!archivos?.length) throw new ErrorHttp(422, "ADJUNTOS_REQUERIDOS", "Selecciona al menos un archivo.");
  return archivos.map(({ originalname, mimetype, buffer }) => {
    const nombre = originalname.normalize("NFC");
    const segmentos = nombre.toLowerCase().split(".");
    if ([...nombre].length > 160 || nombre !== nombre.trim() || nombre.startsWith(".") ||
        /[/\\<>:"|?*\p{Cc}\p{Cf}]/u.test(nombre) || segmentos.slice(1, -1).some((s) => extensionesActivas.has(s.trim()))) {
      throw new ErrorHttp(422, "NOMBRE_ADJUNTO_INVALIDO", "Usa un nombre simple y una extensión permitida.");
    }
    if (buffer.length > maxBytes) throw new ErrorHttp(413, "ADJUNTO_GRANDE", "El archivo supera el límite por adjunto.");
    const mime = tipos.get(extname(nombre).toLowerCase());
    if (!mime || firma(buffer) !== mime || (mimetype && mimetype !== "application/octet-stream" && mimetype !== mime)) {
      throw new ErrorHttp(415, "FORMATO_ADJUNTO_INVALIDO", "Usa un PDF, PNG, JPEG o WEBP con formato y extensión coincidentes.");
    }
    return { nombre, mime, buffer };
  });
}
