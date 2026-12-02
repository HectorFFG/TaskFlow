import assert from "node:assert/strict";
import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const pool = crearPool();
let servidor;

function percentil(ordenados, p) {
  return Number(ordenados[Math.ceil(ordenados.length * p) - 1].toFixed(2));
}

try {
  await confirmarAislamiento(pool);
  const config = configPruebas();
  const app = await crearApp({ pool, config });
  servidor = await new Promise((resolver, rechazar) => {
    const http = createServer(app).listen(0, "127.0.0.1", () => resolver(http));
    http.once("error", rechazar);
  });
  const base = "http://127.0.0.1:" + servidor.address().port + "/api/v1";
  const ingreso = await fetch(base + "/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ correo: correoDemo("admin"), contrasena: claveDemo() }),
  });
  assert.equal(ingreso.status, 200);
  const { datos: sesion } = await ingreso.json();
  const headers = { Authorization: "Bearer " + sesion.accessToken };
  const { rows: [dias] } = await pool.query(`
    SELECT (hoy-30)::text inicio,(hoy+5)::text fin,hoy::text
    FROM (SELECT (current_timestamp AT TIME ZONE 'America/Tegucigalpa')::date AS hoy) q
  `);
  const { rows: [lider] } = await pool.query("SELECT id FROM public.usuarios WHERE correo=$1", [correoDemo("elena")]);
  const alta = await fetch(base + "/proyectos", { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ nombre: "Carga sintética QA", descripcion: "Medición reproducible", liderId: lider.id,
      fechaInicio: dias.inicio, fechaFin: dias.fin }),
  });
  assert.equal(alta.status, 201);
  const { datos: proyecto } = await alta.json();
  await pool.query(`
    INSERT INTO public.tareas (proyecto_id,titulo,estado_codigo,fecha_vencimiento,finalizada_en,posicion)
    SELECT $1, 'Tarea de carga ' || lpad(n::text,3,'0'),
      (ARRAY['pendiente','en_proceso','finalizado'])[1+n%3], $2::date-(n%5),
      CASE WHEN n%3=2 THEN clock_timestamp() END, n
    FROM generate_series(1,600) n
  `, [proyecto.id, dias.hoy]);
  const ruta = "/proyectos/" + proyecto.id;
  const fechas = "?desde=" + dias.hoy + "&hasta=" + dias.hoy;
  const casos = [
    ["salud", "/salud", 24],
    ["proyectos", "/proyectos?limite=6", 24],
    ["proyectos-con-resumen", "/proyectos?limite=6&resumen=true", 24],
    ["tareas-pagina-25", ruta + "/tareas?pagina=25&limite=20", 24],
    ["dashboard-600", ruta + "/dashboard", 24],
    ["vista-reporte-120", ruta + "/reportes/tareas" + fechas + "&limite=12", 24],
    ["pdf-120", ruta + "/reportes/tareas.pdf" + fechas, 10],
    ["xlsx-120", ruta + "/reportes/tareas.xlsx" + fechas, 10],
  ];
  const resultados = [];
  for (const [caso, path, n] of casos) {
    const medidas = [];
    let bytes;
    for (let i = 0; i < n + 3; i++) {
      const inicio = performance.now();
      const respuesta = await fetch(base + path, { headers });
      assert.equal(respuesta.status, 200, caso);
      bytes = (await respuesta.arrayBuffer()).byteLength;
      if (i >= 3) medidas.push(performance.now() - inicio);
    }
    medidas.sort((a, b) => a - b);
    resultados.push({ caso, n, p50Ms: percentil(medidas, 0.5), p95Ms: percentil(medidas, 0.95), bytes });
  }
  const { rows: [version] } = await pool.query("SHOW server_version");
  console.log(JSON.stringify({ node: process.version, postgres: version.server_version, tareas: 600, calentamiento: 3, resultados }));
} finally {
  if (servidor) {
    servidor.closeAllConnections();
    await new Promise((resolver) => servidor.close(resolver));
  }
  await pool.end();
}
