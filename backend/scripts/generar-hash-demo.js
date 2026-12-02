import bcrypt from "bcrypt";

const clave = process.env.TASKFLOW_DEMO_PASSWORD;
if (!clave || clave.length < 12 || Buffer.byteLength(clave, "utf8") > 72) {
  throw new Error("Define TASKFLOW_DEMO_PASSWORD solo para el entorno de demostración local (12 caracteres como mínimo y hasta 72 bytes).");
}
console.log(await bcrypt.hash(clave, 12));
