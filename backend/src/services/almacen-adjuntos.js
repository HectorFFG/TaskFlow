import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import { validarDirectorioAdjuntos } from "../config/adjuntos.js";
import { ErrorHttp } from "../utils/http.js";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export async function crearAlmacenAdjuntos(directorio, generarClave = randomUUID) {
  await mkdir(validarDirectorioAdjuntos(directorio), { recursive: true, mode: 0o700 });
  const raiz = validarDirectorioAdjuntos(await realpath(directorio));

  function ruta(clave) {
    if (!uuid.test(clave)) throw new Error("Clave de almacenamiento inválida.");
    return join(raiz, clave + ".bin");
  }

  async function retirar(clave) {
    try {
      await unlink(ruta(clave));
      return true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return false;
    }
  }

  async function guardar(buffer, registrarClave) {
    for (let intento = 0; intento < 3; intento++) {
      const clave = generarClave();
      let archivo;
      try {
        archivo = await open(ruta(clave), "wx", 0o600);
      } catch (error) {
        if (error.code === "EEXIST") continue;
        throw error;
      }
      registrarClave(clave);
      try {
        await archivo.writeFile(buffer);
        await archivo.sync();
        return clave;
      } finally {
        await archivo.close();
      }
    }
    throw new ErrorHttp(503, "ALMACEN_NO_DISPONIBLE", "No se pudo reservar espacio para el adjunto. Vuelve a intentar.");
  }

  async function abrir(clave, bytes) {
    const nombre = ruta(clave);
    let archivo;
    try {
      const entrada = await lstat(nombre);
      if (!entrada.isFile()) throw new Error("El adjunto no es un archivo regular.");
      archivo = await open(nombre, "r");
      const estado = await archivo.stat();
      if (!estado.isFile() || estado.size !== bytes || estado.dev !== entrada.dev || estado.ino !== entrada.ino) {
        throw new Error("El archivo abierto difiere del adjunto esperado.");
      }
      return archivo;
    } catch {
      await archivo?.close();
      throw new ErrorHttp(503, "ADJUNTO_NO_DISPONIBLE", "El contenido de este adjunto no está disponible.");
    }
  }

  async function inventario() {
    const archivos = new Map();
    let otros = 0;
    for (const entrada of await readdir(raiz, { withFileTypes: true })) {
      const clave = entrada.name.slice(0, -4);
      if (entrada.isFile() && entrada.name.endsWith(".bin") && uuid.test(clave)) archivos.set(clave, await lstat(ruta(clave)));
      else otros++;
    }
    return { archivos, otros };
  }

  return { guardar, abrir, retirar, inventario };
}
