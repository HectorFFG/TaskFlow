import pg from "pg";

const { Pool } = pg;

export function crearPool(entorno = process.env) {
  const { PGHOST, PGPORT = "5432", PGDATABASE, PGUSER, PGPASSWORD } = entorno;
  if (!PGHOST?.trim() || !PGPASSWORD) {
    throw new Error("Configura PGHOST y PGPASSWORD para PostgreSQL.");
  }
  if (PGDATABASE !== "proyecto6_dev" || PGUSER !== "proyecto6_app") {
    throw new Error("Usa proyecto6_dev con el rol limitado proyecto6_app.");
  }
  if (!/^\d{1,5}$/.test(PGPORT) || Number(PGPORT) < 1 || Number(PGPORT) > 65535) {
    throw new Error("PGPORT debe ser un puerto TCP válido.");
  }
  return new Pool({
    host: PGHOST,
    port: Number(PGPORT),
    database: PGDATABASE,
    user: PGUSER,
    password: PGPASSWORD,
    connectionTimeoutMillis: 5000,
    application_name: "TaskFlow",
  });
}

export async function enTransaccion(pool, operacion, { lecturaConsistente = false } = {}) {
  const cliente = await pool.connect();
  let errorConexion;
  try {
    await cliente.query(lecturaConsistente
      ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
      : "BEGIN ISOLATION LEVEL READ COMMITTED");
    const resultado = await operacion(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    try {
      await cliente.query("ROLLBACK");
    } catch (errorRollback) {
      errorConexion = errorRollback;
      throw new AggregateError([error, errorRollback], "Falló la operación y su reversión.");
    }
    throw error;
  } finally {
    cliente.release(errorConexion);
  }
}
