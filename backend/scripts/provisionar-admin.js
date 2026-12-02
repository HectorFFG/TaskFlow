import { crearPool } from "../src/config/postgres.js";
import { provisionarPrimerAdmin } from "../src/services/cuentas.js";
import { ErrorHttp } from "../src/utils/http.js";
import { validarAdministradorInicial } from "../src/validators/usuarios.js";

let pool;
try {
  if (!["127.0.0.1", "localhost", "::1"].includes(process.env.PGHOST)) {
    throw new ErrorHttp(400, "PROVISION_LOCAL", "Provisiona la cuenta desde la instancia local de TaskFlow.");
  }
  const datos = await validarAdministradorInicial({
    nombre: process.env.TASKFLOW_ADMIN_NOMBRE,
    correo: process.env.TASKFLOW_ADMIN_CORREO,
    contrasena: process.env.TASKFLOW_ADMIN_PASSWORD,
  });
  pool = crearPool();
  await provisionarPrimerAdmin(pool, datos);
  console.log("Cuenta administradora inicial creada.");
} catch (error) {
  console.error(error instanceof ErrorHttp ? error.message : "No se pudo crear la cuenta administradora.");
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}
