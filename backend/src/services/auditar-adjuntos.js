import { createHash } from "node:crypto";
import { enTransaccion } from "../config/postgres.js";
import { bloquearAlmacen, inventario } from "../models/adjuntos.js";

async function huella(almacen, fila) {
  const archivo = await almacen.abrir(fila.clave, fila.bytes);
  const hash = createHash("sha256");
  for await (const bloque of archivo.createReadStream()) hash.update(bloque);
  return hash.digest("hex");
}

export function auditarAdjuntos(pool, almacen, limpiar = false) {
  return enTransaccion(pool, async (db) => {
    // Las transacciones de carga y de retirada física esperan mientras se cotejan disco y base.
    await bloquearAlmacen(db, true);
    const filas = await inventario(db);
    const { archivos, otros } = await almacen.inventario();
    const registrados = new Set(filas.map((fila) => fila.clave));
    const informe = { activos: 0, faltantes: 0, incongruentes: 0, retiradosEnDisco: 0, huerfanos: 0, otros, purgados: 0 };
    for (const fila of filas) {
      const presente = archivos.get(fila.clave);
      if (fila.retirado) {
        if (presente) {
          informe.retiradosEnDisco++;
          if (limpiar && await almacen.retirar(fila.clave)) informe.purgados++;
        }
      } else {
        informe.activos++;
        if (!presente) informe.faltantes++;
        else if (presente.size !== fila.bytes || (await huella(almacen, fila)) !== fila.sha256) informe.incongruentes++;
      }
    }
    for (const clave of archivos.keys()) {
      if (!registrados.has(clave)) {
        informe.huerfanos++;
        if (limpiar && await almacen.retirar(clave)) informe.purgados++;
      }
    }
    return informe;
  });
}
