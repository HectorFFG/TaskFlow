import assert from "node:assert/strict";
import { crearPool } from "../src/config/postgres.js";

const pool = crearPool();
try {
  const { rows: [info] } = await pool.query(`
    SELECT current_database() AS base, current_user AS usuario,
           current_setting('server_version') AS version,
           NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS limitado
    FROM pg_catalog.pg_roles WHERE rolname = current_user
  `);
  assert.equal(info.base, "proyecto6_dev");
  assert.equal(info.usuario, "proyecto6_app");
  assert.equal(info.limitado, true);

  const { rows: [esquema] } = await pool.query(`
    SELECT (SELECT count(*)::int FROM public.taskflow_migraciones) AS migraciones,
           (SELECT count(*)::int FROM public.roles) AS roles,
           (SELECT count(*)::int FROM public.estados) AS estados,
           (SELECT count(*)::int FROM public.prioridades) AS prioridades
  `);
  assert.equal(esquema.roles, 3);
  assert.equal(esquema.estados, 3);
  assert.equal(esquema.prioridades, 4);
  assert.ok(esquema.migraciones >= 4);
  console.log(JSON.stringify({ ...info, ...esquema }));
} finally {
  await pool.end();
}
