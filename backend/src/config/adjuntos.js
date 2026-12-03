import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const backend = fileURLToPath(new URL("../../", import.meta.url));
const repositorio = resolve(backend, "..");
const storage = resolve(backend, "storage");
const MiB = 1024 * 1024;

function dentro(padre, ruta) {
  const posicion = relative(padre, ruta);
  return !isAbsolute(posicion) && posicion !== ".." && !posicion.startsWith(".." + sep);
}

export function validarDirectorioAdjuntos(ruta) {
  if (dentro(ruta, repositorio) || (dentro(repositorio, ruta) && !dentro(storage, ruta))) {
    throw new Error("El almacenamiento de adjuntos debe estar en backend/storage o en una carpeta ajena al repositorio.");
  }
  return ruta;
}

export function configurarAdjuntos(entorno = process.env) {
  const valor = entorno.TASKFLOW_ADJUNTOS_MAX_BYTES ?? String(10 * MiB);
  const maxArchivo = Number(valor);
  if (!/^\d+$/.test(valor) || !Number.isSafeInteger(maxArchivo) || maxArchivo < 1 || maxArchivo > 10 * MiB) {
    throw new Error("TASKFLOW_ADJUNTOS_MAX_BYTES debe estar entre 1 y 10485760.");
  }
  const directorio = validarDirectorioAdjuntos(resolve(backend, entorno.TASKFLOW_ADJUNTOS_DIR || "storage/adjuntos"));
  const maxArchivos = 3;
  return { directorio, maxArchivo, maxArchivos, maxSolicitud: maxArchivos * maxArchivo + 64 * 1024, maxPorTarea: 50, maxBytesTarea: 100 * MiB };
}
