import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import ExcelJS from "exceljs";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const pool = crearPool();
const actores = {};
const url = "/api/v1";
const demo = (n) => "20000000-0000-4000-8000-00000000000" + n;
const equipo = (n) => "30000000-0000-4000-8000-00000000000" + n;
const tipos = ["proyectos", "tareas", "vencidas", "productividad", "resumen"];
let api, hoy, ayer, inicio, fin;

function llamar(alias, metodo, ruta, datos) {
  const req = api[metodo](url + ruta);
  if (alias) req.set("Authorization", "Bearer " + actores[alias].token);
  if (datos) req.send(datos);
  return req;
}

before(async () => {
  await confirmarAislamiento(pool);
  api = request(await crearApp({ pool, config: configPruebas() }));
  for (const alias of ["admin", "elena", "ana", "sara"]) {
    const { body: { datos } } = await api.post(url + "/auth/login").send({ correo: correoDemo(alias), contrasena: claveDemo() }).expect(200);
    actores[alias] = { id: datos.usuario.id, token: datos.accessToken };
  }
  const { rows } = await pool.query("SELECT (hoy-30)::text AS inicio,(hoy-1)::text AS ayer,hoy::text,(hoy+30)::text AS fin " +
    "FROM (SELECT (current_timestamp AT TIME ZONE 'America/Tegucigalpa')::date AS hoy) f");
  ({ hoy, ayer, inicio, fin } = rows[0]);
});
after(async () => pool.end());

async function crearProyecto(nombre) {
  const { body: { datos } } = await llamar("admin", "post", "/proyectos", {
    nombre, descripcion: "Proyecto sintético de reportes", liderId: actores.elena.id, fechaInicio: inicio, fechaFin: fin,
  }).expect(201);
  return datos.id;
}

function bytes(res, terminar) {
  const partes = [];
  res.on("data", (parte) => partes.push(parte));
  res.on("end", () => terminar(null, Buffer.concat(partes)));
}

function archivo(alias, ruta) {
  return llamar(alias, "get", ruta).buffer(true).parse(bytes);
}

async function compararExcel(buffer, vista) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(buffer);
  const hoja = libro.getWorksheet("Datos");
  assert.equal(hoja.actualRowCount, vista.paginacion.total + 1);
  assert.deepEqual(hoja.getRow(1).values.slice(1), vista.datos.columnas.map((c) => c.titulo));
  assert.equal(hoja.views[0].state, "frozen");
  assert.ok(hoja.autoFilter);
  assert.ok(libro.getWorksheet("Resumen"));
  for (const [index, registro] of vista.datos.filas.entries()) {
    for (const [j, col] of vista.datos.columnas.entries()) {
      const celda = hoja.getRow(index + 2).getCell(j + 1);
      const esperado = registro[col.clave];
      if (esperado === null) assert.equal(celda.value, null);
      else if (col.tipo === "fecha") assert.equal(celda.value.toISOString().slice(0, 10), esperado);
      else if (col.tipo === "porcentaje") assert.equal(celda.value, esperado / 100);
      else assert.equal(celda.value, esperado);
      assert.notEqual(celda.type, ExcelJS.ValueType.Formula);
    }
  }
  return hoja;
}

test("los seis indicadores globales y el avance coinciden con consultas independientes", async () => {
  const { body: { datos } } = await llamar("admin", "get", "/dashboard").expect(200);
  const { rows: [real] } = await pool.query(`
    SELECT count(*)::int tareas, count(*) FILTER (WHERE t.estado_codigo='pendiente')::int pendientes,
      count(*) FILTER (WHERE t.estado_codigo='en_proceso')::int "enProceso",
      count(*) FILTER (WHERE t.estado_codigo='finalizado')::int finalizadas,
      count(*) FILTER (WHERE t.estado_codigo<>'finalizado' AND t.fecha_vencimiento < $1)::int vencidas,
      (SELECT count(*)::int FROM public.proyectos p WHERE p.eliminado_en IS NULL AND p.archivado_en IS NULL) AS "proyectosActivos"
    FROM public.tareas t JOIN public.proyectos p ON p.id=t.proyecto_id
    WHERE t.eliminada_en IS NULL AND t.archivada_en IS NULL AND p.eliminado_en IS NULL AND p.archivado_en IS NULL
  `, [hoy]);
  for (const [clave, esperado] of Object.entries(real)) assert.equal(datos.indicadores[clave], esperado, clave);
  assert.equal(datos.indicadores.avance, Number((100 * real.finalizadas / real.tareas).toFixed(2)));
  assert.equal(datos.prioridades.reduce((n,p) => n + p.tareas, 0), real.tareas);
  assert.equal(datos.finalizadasPorSemana.length, 8);
  assert.ok(datos.avancePorProyecto.some((p) => p.id === demo(3) && p.avance === 0 && p.tareas === 0));
});

test("ámbito global, proyecto, equipo y responsable aplican los permisos de cada cuenta", async () => {
  const { body: { datos: personal } } = await llamar("ana", "get", "/dashboard").expect(200);
  const { rows: [propias] } = await pool.query(`
    SELECT count(*)::int AS total FROM public.tareas
    WHERE proyecto_id=$1 AND responsable_id=$2 AND archivada_en IS NULL AND eliminada_en IS NULL
  `, [demo(1), actores.ana.id]);
  assert.equal(personal.indicadores.tareas, propias.total);
  await llamar("ana", "get", "/proyectos/" + demo(2) + "/dashboard").expect(404);
  await llamar("ana", "get", "/proyectos/" + demo(1) + "/dashboard?equipoId=" + equipo(2)).expect(404);
  await llamar("ana", "get", "/dashboard?equipoId=" + equipo(1)).expect(422);
  await llamar("ana", "get", "/dashboard?proyectoId=" + demo(1) + "&responsableId=" + actores.elena.id).expect(404);
  const { body: { datos: segmentado } } = await llamar("elena", "get",
    "/dashboard?proyectoId=" + demo(1) + "&equipoId=" + equipo(1) + "&responsableId=" + actores.ana.id +
    "&desde=" + inicio + "&hasta=" + fin + "&estado=pendiente").expect(200);
  const { rows: [real] } = await pool.query(`
    SELECT count(*)::int AS total FROM public.tareas t
    WHERE t.proyecto_id=$1 AND t.responsable_id=$2 AND t.archivada_en IS NULL AND t.eliminada_en IS NULL
        AND t.estado_codigo='pendiente' AND t.fecha_vencimiento BETWEEN $3 AND $4
        AND EXISTS (SELECT 1 FROM public.equipo_integrantes e WHERE e.proyecto_id=t.proyecto_id AND e.equipo_id=$5
           AND e.usuario_id=t.responsable_id AND e.retirado_en IS NULL)
  `, [demo(1), actores.ana.id, inicio, fin, equipo(1)]);
  assert.equal(segmentado.indicadores.tareas, real.total);
  assert.equal(segmentado.indicadores.finalizadas, 0);
  assert.ok(segmentado.opciones.equipos.some(({ id }) => id === equipo(1)));
  await llamar("elena", "get", "/dashboard?desde=" + fin + "&hasta=" + inicio).expect(422);
});

test("sin proyectos, sin tareas y cierre/reapertura coherentes en avance, vencimiento y serie", async () => {
  const { body: { datos: usuario } } = await llamar("admin", "post", "/usuarios", {
    nombre: "Cuenta sin proyectos", correo: correoDemo("sin-proyectos-f6"), rol: "colaborador", contrasena: claveDemo(),
  }).expect(201);
  const { body: { datos: sesion } } = await api.post(url + "/auth/login").send({ correo: usuario.correo, contrasena: claveDemo() }).expect(200);
  const { body: { datos: vacio } } = await api.get(url + "/dashboard").set("Authorization", "Bearer " + sesion.accessToken).expect(200);
  assert.equal(vacio.indicadores.proyectosActivos, 0);
  assert.equal(vacio.indicadores.tareas, 0);
  assert.equal(vacio.indicadores.avance, 0);
  const proyecto = await crearProyecto("Prueba de avance real");
  const ruta = "/proyectos/" + proyecto;
  const consultar = async () => (await llamar("elena", "get", ruta + "/dashboard").expect(200)).body.datos;
  assert.equal((await consultar()).indicadores.avance, 0);
  const { body: { datos: tarea } } = await llamar("elena", "post", ruta + "/tareas", {
    titulo: "Tarea de avance", fechaVencimiento: ayer,
  }).expect(201);
  assert.equal((await consultar()).indicadores.vencidas, 1);
  const { body: { datos: cerrada } } = await llamar("elena", "patch", ruta + "/tareas/" + tarea.id + "/estado", {
    estado: "finalizado", version: tarea.version,
  }).expect(200);
  const cierre = await consultar();
  assert.equal(cierre.indicadores.avance, 100);
  assert.equal(cierre.indicadores.vencidas, 0);
  assert.equal(cierre.indicadores.finalizadasConPlazo, 1);
  assert.equal(cierre.indicadores.aTiempo, 0);
  assert.equal(cierre.finalizadasPorSemana.at(-1).finalizadas, 1);
  await llamar("elena", "patch", ruta + "/tareas/" + tarea.id + "/estado", {
    estado: "pendiente", version: cerrada.version,
  }).expect(200);
  const reapertura = await consultar();
  assert.equal(reapertura.indicadores.avance, 0);
  assert.equal(reapertura.indicadores.vencidas, 1);
  assert.equal(reapertura.finalizadasPorSemana.at(-1).finalizadas, 0);
});

test("vistas previas y los cinco reportes descargables preservan ámbitos y contenido", async () => {
  await llamar("elena", "get", "/reportes/tareas").expect(403);
  await llamar("elena", "get", "/reportes/tareas.pdf").expect(403);
  await llamar("elena", "get", "/proyectos/" + demo(2) + "/reportes/tareas.xlsx").expect(404);
  await llamar("ana", "get", "/proyectos/" + demo(1) + "/reportes/tareas.pdf").expect(403);
  await llamar(null, "get", "/reportes/proyectos.pdf").expect(401);
  for (const tipo of tipos) {
    const ruta = "/proyectos/" + demo(1) + "/reportes/" + tipo;
    const { body: vista } = await llamar("elena", "get", ruta + "?limite=100").expect(200);
    assert.ok(vista.paginacion.total > 0);
    const q = "?huella=" + vista.datos.huella;
    const xlsx = await archivo("elena", ruta + ".xlsx" + q).expect(200).expect("Content-Type", /spreadsheetml/);
    assert.match(xlsx.headers["content-disposition"], new RegExp("taskflow-" + tipo + "\\.xlsx"));
    await compararExcel(xlsx.body, vista);
    const pdf = await archivo("elena", ruta + ".pdf" + q).expect(200).expect("Content-Type", /application\/pdf/);
    assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
    if (vista.paginacion.total <= 10) {
      assert.equal((pdf.body.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length, 1);
    }
    if (process.env.TASKFLOW_EVIDENCIA_REPORTES === "1") {
      const carpeta = new URL("../../output/reportes/", import.meta.url);
      const pdfs = new URL("../../output/pdf/", import.meta.url);
      await Promise.all([mkdir(carpeta, { recursive: true }), mkdir(pdfs, { recursive: true })]);
      await writeFile(new URL(tipo + ".pdf", pdfs), pdf.body);
      await writeFile(new URL(tipo + ".xlsx", carpeta), xlsx.body);
    }
  }
});

test("reportes vacíos, XLSX de texto seguro, vista paginada y PDF multipágina verificables", async () => {
  const p = await crearProyecto("Prueba de volumen y acentos");
  const ruta = "/proyectos/" + p + "/reportes/tareas";
  const { body: vacio } = await llamar("elena", "get", ruta).expect(200);
  assert.equal(vacio.paginacion.total, 0);
  await compararExcel((await archivo("elena", ruta + ".xlsx").expect(200)).body, vacio);
  await archivo("elena", ruta + ".pdf").expect(200);
  await pool.query(`
    INSERT INTO public.tareas (proyecto_id,titulo,fecha_vencimiento,posicion)
    SELECT $1, CASE WHEN serie=1 THEN '=1+1' ELSE 'Validación sísmica · área académica ' || lpad(serie::text,3,'0') END,
      $2, serie FROM generate_series(1,120) serie
  `, [p, hoy]);
  await llamar("elena", "get", ruta + ".pdf?huella=" + vacio.datos.huella).expect(409);
  const { body: primera } = await llamar("elena", "get", ruta + "?limite=100").expect(200);
  const { body: segunda } = await llamar("elena", "get", ruta + "?limite=100&pagina=2").expect(200);
  assert.equal(primera.paginacion.total, 120);
  assert.equal(segunda.paginacion.totalPaginas, 2);
  assert.equal(primera.datos.huella, segunda.datos.huella);
  const q = "?huella=" + primera.datos.huella;
  const pdf = await archivo("elena", ruta + ".pdf" + q).expect(200);
  const paginasPdf = (pdf.body.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
  assert.ok(paginasPdf > 1 && paginasPdf <= 12);
  const xlsx = await archivo("elena", ruta + ".xlsx" + q).expect(200);
  primera.datos.filas.push(...segunda.datos.filas);
  const hoja = await compararExcel(xlsx.body, primera);
  assert.equal(hoja.getCell("B2").value, "=1+1");
  assert.equal(hoja.getCell("B2").type, ExcelJS.ValueType.String);
  if (process.env.TASKFLOW_EVIDENCIA_REPORTES === "1") {
    const carpeta = new URL("../../output/reportes/", import.meta.url);
    await writeFile(new URL("../../output/pdf/tareas-multipagina.pdf", import.meta.url), pdf.body);
    await writeFile(new URL("tareas-multipagina.xlsx", carpeta), xlsx.body);
  }
  const { rows: [auditoria] } = await pool.query("SELECT count(*)::int AS total FROM public.bitacora_actividades " +
    "WHERE proyecto_id=$1 AND accion='exportar_reporte' AND cambios->>'filas'='120'", [p]);
  assert.equal(auditoria.total, 2);
});
