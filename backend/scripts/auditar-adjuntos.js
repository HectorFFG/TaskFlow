import { configurarAdjuntos } from "../src/config/adjuntos.js";
import { crearPool } from "../src/config/postgres.js";
import { crearAlmacenAdjuntos } from "../src/services/almacen-adjuntos.js";
import { auditarAdjuntos } from "../src/services/auditar-adjuntos.js";

const argumentos = process.argv.slice(2);
if (argumentos.length > 1 || (argumentos.length && argumentos[0] !== "--limpiar")) {
  console.error("Usa adjuntos:auditar o adjuntos:auditar -- --limpiar.");
  process.exitCode = 2;
} else {
  let pool;
  try {
    pool = crearPool();
    const almacen = await crearAlmacenAdjuntos(configurarAdjuntos().directorio);
    const informe = await auditarAdjuntos(pool, almacen, argumentos.length === 1);
    console.log(JSON.stringify(informe));
    if (informe.faltantes || informe.incongruentes) process.exitCode = 2;
  } catch {
    console.error("No se pudo cotejar el almacenamiento de adjuntos. Comprueba permisos, configuración y conexión.");
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
