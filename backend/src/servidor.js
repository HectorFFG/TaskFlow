import { createServer } from "node:http";
import { crearApp } from "./app.js";
import { cargarConfiguracion } from "./config/entorno.js";
import { crearPool } from "./config/postgres.js";

async function iniciar() {
  const config = cargarConfiguracion();
  const pool = crearPool();
  pool.on("error", () => console.error("Conexión PostgreSQL inactiva interrumpida."));

  try {
    const { rowCount } = await pool.query("SELECT 1 FROM public.taskflow_migraciones WHERE version=9");
    if (!rowCount) throw new Error("La versión 9 del esquema TaskFlow es requerida.");
    const app = await crearApp({ pool, config });
    const servidor = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, app);
    servidor.once("error", async () => {
      console.error("No se pudo abrir el puerto de TaskFlow.");
      await pool.end();
      process.exitCode = 1;
    });
    for (const senal of ["SIGINT", "SIGTERM"]) {
      process.once(senal, () => servidor.close(() => { void pool.end(); }));
    }
    servidor.listen(config.puerto, config.host, () => {
      console.log(`TaskFlow API disponible en http://${config.host}:${config.puerto}/api/v1`);
    });
  } catch (error) {
    await pool.end();
    throw error;
  }
}

try {
  await iniciar();
} catch {
  console.error("No se pudo iniciar TaskFlow. Revisa las variables, las migraciones de PostgreSQL y el almacenamiento de adjuntos.");
  process.exitCode = 1;
}
