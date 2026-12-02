import { execFile } from "node:child_process";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { pdfPrueba } from "./archivos-ficticios.js";
import { claveAleatoria, claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const ejecutar = promisify(execFile);
const pool = crearPool();
let servidor, temporal, archivo, informe, adjunto;
try {
  await confirmarAislamiento(pool);
  const app = await crearApp({ pool, config: configPruebas() });
  await new Promise((resuelve, rechaza) => {
    servidor = app.listen(0, "127.0.0.1", resuelve);
    servidor.once("error", rechaza);
  });
  const variables = {
    baseUrl: "http://127.0.0.1:" + servidor.address().port + "/api/v1",
    correoAdmin: correoDemo("admin"),
    correoLider: correoDemo("elena"),
    correoColaborador: correoDemo("ana"),
    correoAjeno: correoDemo("sara"),
    claveDemo: claveDemo(),
    claveNueva: claveAleatoria(),
  };
  temporal = await mkdtemp(join(tmpdir(), "taskflow-postman-"));
  archivo = join(temporal, "prueba.postman_environment.json");
  informe = join(temporal, "resultado.json");
  adjunto = join(temporal, "adjunto-qa.pdf");
  await writeFile(adjunto, await pdfPrueba(), { flag: "wx", mode: 0o600 });
  await writeFile(archivo, JSON.stringify({
    name: "TaskFlow aislado",
    values: Object.entries(variables).map(([key, value]) => ({ key, value, enabled: true })),
    _postman_variable_scope: "environment",
  }), { flag: "wx", mode: 0o600 });

  // Las credenciales de PostgreSQL y de Postman Cloud no se heredan al ejecutar la colección local.
  const entorno = { ...process.env, CI: "true", NO_COLOR: "1" };
  delete entorno.POSTMAN_API_KEY;
  delete entorno.PGPASSWORD;
  delete entorno.TASKFLOW_DEMO_PASSWORD;
  const cli = fileURLToPath(new URL("../node_modules/postman-cli/bin/postman.js", import.meta.url));
  for (const fase of [3, 4, 6, 11, 12, 13]) {
    const coleccion = fileURLToPath(new URL("../../postman/TaskFlow-Fase-" + fase + ".postman_collection.json", import.meta.url));
    const fallo = await ejecutar(process.execPath, [
      cli, "collection", "run", coleccion, "--environment", archivo,
      "--working-dir", temporal, "--no-insecure-file-read", "--no-upload-all-headers-and-bodies",
      "--no-report-events", "--timeout-request", "5000", "--reporters", "json",
      "--reporter-json-structure", "newman", "--reporter-json-export", informe,
      "--reporter-json-omitAllHeadersAndBody",
    ], { env: entorno, timeout: 120000, windowsHide: true }).then(() => null, (error) => error);

    const { run } = JSON.parse(await readFile(informe, "utf8"));
    const { requests, assertions } = run.stats;
    console.log(JSON.stringify({
      fase, solicitudes: requests.total, solicitudesFallidas: requests.failed,
      aserciones: assertions.total, asercionesFallidas: assertions.failed,
    }));
    if (fallo || requests.total === 0 || assertions.total === 0 || requests.failed || assertions.failed || run.failures?.length) {
      // Los nombres de solicitud provienen de la colección local. No se imprimen cuerpos ni mensajes de aserción.
      const solicitudes = run.failures?.map((entrada) => entrada.source?.name).filter(Boolean) ?? [];
      console.error("Fase " + fase + " fallida. Solicitudes: " + [...new Set(solicitudes)].join(", "));
      throw new Error("Informe Postman incompleto o con fallos.");
    }
    await unlink(informe);
  }
} catch (error) {
  const codigo = typeof error.code === "number" ? error.code : "sin informe";
  console.error("No se pudo verificar la colección Postman aislada (" + codigo + ").");
  process.exitCode = 1;
} finally {
  try {
    for (const ruta of [archivo, informe, adjunto].filter(Boolean)) {
      await unlink(ruta).catch((error) => { if (error.code !== "ENOENT") throw error; });
    }
    if (temporal) await rmdir(temporal);
  } finally {
    if (servidor) {
      servidor.closeAllConnections();
      await new Promise((resolver) => servidor.close(resolver));
    }
    await pool.end();
  }
}
