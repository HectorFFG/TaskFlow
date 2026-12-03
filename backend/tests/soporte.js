import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { cargarConfiguracion } from "../src/config/entorno.js";

export const correoDemo = (alias) => alias + "@demo.taskflow.test";
export const claveDemo = () => {
  assert.ok(process.env.TASKFLOW_DEMO_PASSWORD, "Ejecuta la suite PostgreSQL aislada.");
  return process.env.TASKFLOW_DEMO_PASSWORD;
};
export const claveAleatoria = () => randomBytes(24).toString("hex");
export const configPruebas = () => ({
  ...cargarConfiguracion({ NODE_ENV: "test", JWT_SECRET: randomBytes(32).toString("hex"),
    TASKFLOW_ADJUNTOS_DIR: process.env.TASKFLOW_ADJUNTOS_DIR }),
  limiteLoginIp: 200,
  limiteLoginCuenta: 100,
});

export async function confirmarAislamiento(pool) {
  assert.equal(process.env.PGHOST, "127.0.0.1");
  assert.notEqual(process.env.PGPORT, "5432");
  const { rows: [{ entorno }] } = await pool.query(
    "SELECT current_setting('taskflow.entorno', true) AS entorno",
  );
  assert.equal(entorno, "aislado", "La suite solo admite el clúster temporal de TaskFlow.");
}
