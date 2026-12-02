import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { crearAlmacenAdjuntos } from "../src/services/almacen-adjuntos.js";
import { auditarAdjuntos } from "../src/services/auditar-adjuntos.js";
import { verificarArchivos } from "../src/validators/adjuntos.js";
import { pdfPrueba, pngPrueba } from "./archivos-ficticios.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const pool = crearPool();
const p = "/proyectos/20000000-0000-4000-8000-000000000001";
const otro = "/proyectos/20000000-0000-4000-8000-000000000002";
const t = "/tareas/50000000-0000-4000-8000-000000000002";
const ajena = "/tareas/50000000-0000-4000-8000-000000000004";
const ruta = p + t + "/adjuntos";
const sesiones = {};
let api, config, directorio, pdf;

function llamar(rol, metodo, url, cliente = api) {
  const r = cliente[metodo]("/api/v1" + url);
  return rol ? r.set("Authorization", "Bearer " + sesiones[rol]) : r;
}

const adjuntar = (r, buffer, nombre, mime) => r.attach("archivos", buffer, { filename: nombre, contentType: mime });

function binario(res, callback) {
  const fragmentos = [];
  res.on("data", (b) => fragmentos.push(b));
  res.once("end", () => callback(null, Buffer.concat(fragmentos)));
  res.once("error", callback);
}

async function subir(rol, nombre = "Acta.pdf") {
  return (await adjuntar(llamar(rol, "post", ruta), pdf, nombre, "application/pdf").expect(201)).body.datos[0];
}

before(async () => {
  await confirmarAislamiento(pool);
  config = configPruebas();
  directorio = config.adjuntos.directorio;
  assert.ok(process.env.TASKFLOW_ADJUNTOS_DIR && directorio === process.env.TASKFLOW_ADJUNTOS_DIR);
  api = request(await crearApp({ pool, config }));
  pdf = await pdfPrueba();
  for (const alias of ["admin", "elena", "ana", "omar", "sara"]) {
    const { body } = await llamar(null, "post", "/auth/login").send({ correo: correoDemo(alias), contrasena: claveDemo() }).expect(200);
    sesiones[alias] = body.datos.accessToken;
  }
});
after(async () => pool.end());

test("carga múltiple, descarga segura, vista de imagen, bitácora y persistencia después de reiniciar", async () => {
  const r = adjuntar(llamar("ana", "post", ruta), pdf, "Acta de reunión.pdf", "application/pdf");
  const { body: { datos: [acta, imagen] } } = await adjuntar(r, pngPrueba, "Imagen.png", "image/png").expect(201);
  assert.deepEqual(Object.keys(acta).sort(), ["autor", "bytes", "creadoEn", "id", "mime", "nombre", "tareaId"]);
  assert.deepEqual([acta.nombre, acta.mime, acta.bytes, acta.autor.nombre], ["Acta de reunión.pdf", "application/pdf", pdf.length, "Ana Demo"]);
  const copia = await subir("ana", acta.nombre);
  assert.notEqual(copia.id, acta.id);
  const { rows: claves } = await pool.query("SELECT clave FROM public.archivos_adjuntos WHERE id=ANY($1::uuid[])", [[acta.id, copia.id]]);
  assert.equal(new Set(claves.map(({ clave }) => clave)).size, 2);
  for (const { clave } of claves) assert.deepEqual(await readFile(join(directorio, clave + ".bin")), pdf);
  const clienteReiniciado = request(await crearApp({ pool, config }));
  const { body } = await llamar("elena", "get", ruta, clienteReiniciado).expect(200);
  assert.equal(body.datos.archivos.length, 3);
  assert.equal(body.datos.limites.maxArchivo, 10 * 1024 ** 2);
  assert.equal(body.datos.limites.directorio, undefined);
  const desc = await llamar("ana", "get", ruta + "/" + acta.id + "/descarga", clienteReiniciado).buffer().parse(binario).expect(200);
  assert.deepEqual(desc.body, pdf);
  assert.match(desc.headers["content-disposition"], /^attachment;/);
  assert.equal(desc.headers["x-content-type-options"], "nosniff");
  assert.equal(desc.headers["cache-control"], "no-store");
  await llamar("elena", "get", ruta + "/" + acta.id + "/vista").expect(415);
  const previa = await llamar("elena", "get", ruta + "/" + imagen.id + "/vista").buffer().parse(binario).expect(200);
  assert.deepEqual(previa.body, pngPrueba);
  assert.equal(previa.headers["content-disposition"], "inline");
  assert.match(previa.headers["content-security-policy"], /sandbox/);
  const tablero = (await llamar("ana", "get", p + "/kanban?limite=100").expect(200)).body.datos;
  assert.equal(tablero.columnas.flatMap((c) => c.tareas).find((tarjeta) => tarjeta.id === acta.tareaId).totalAdjuntos, 3);
  const { rows } = await pool.query("SELECT accion,cambios FROM public.bitacora_actividades WHERE entidad_id=$1 ORDER BY id", [acta.id]);
  assert.deepEqual(rows.map((fila) => fila.accion), ["cargar_adjunto", "descargar_adjunto"]);
  assert.ok(rows.every((fila) => !JSON.stringify(fila.cambios).includes(acta.nombre)));
});

test("ámbito autenticado, permisos de baja, identificadores y nombres tratados como datos", async () => {
  const fila = await subir("elena");
  const url = ruta + "/" + fila.id;
  await llamar(null, "get", url + "/descarga").expect(401);
  await adjuntar(llamar(null, "post", ruta), pdf, "Acta.pdf", "application/pdf").expect(401);
  await llamar("sara", "get", url + "/descarga").expect(404);
  await llamar("omar", "get", url).expect(404);
  await adjuntar(llamar("omar", "post", ruta), pdf, "Acta.pdf", "application/pdf").expect(404);
  await llamar("admin", "get", url.replace(p, otro) + "/descarga").expect(404);
  await llamar("admin", "get", url.replace(t, ajena) + "/descarga").expect(404);
  await llamar("admin", "get", ruta + "/archivo-no-uuid/descarga").expect(422);
  await llamar("ana", "delete", url).expect(403);
  const { rows: [{ clave }] } = await pool.query("SELECT clave FROM public.archivos_adjuntos WHERE id=$1", [fila.id]);
  await llamar("admin", "delete", url).expect(204);
  await llamar("elena", "get", url).expect(404);
  await assert.rejects(readFile(join(directorio, clave + ".bin")), { code: "ENOENT" });
  assert.throws(() => verificarArchivos([{ originalname: "../Acta.pdf", mimetype: "application/pdf", buffer: pdf }], 4096), { codigo: "NOMBRE_ADJUNTO_INVALIDO" });
  await adjuntar(llamar("ana", "post", ruta), pdf, "<acta>.pdf", "application/pdf").expect(422);
  await adjuntar(llamar("ana", "post", ruta), pdf, "acta.html.pdf", "application/pdf").expect(422);
  const propia = await subir("ana", "Mi archivo.pdf");
  await llamar("ana", "delete", ruta + "/" + propia.id).expect(204);
});

test("límites por archivo, lote y tarea, y rechazo atómico de formatos incompatibles", async () => {
  const contenedor = Buffer.alloc(10 * 1024 ** 2 + 1);
  const antes = await readdir(directorio);
  await adjuntar(llamar("ana", "post", ruta), pngPrueba, "falso.pdf", "application/pdf").expect(415);
  await adjuntar(llamar("ana", "post", ruta), pdf, "acta.pdf", "image/png").expect(415);
  await adjuntar(llamar("ana", "post", ruta), Buffer.from("texto de prueba"), "documento.svg", "image/svg+xml").expect(415);
  await adjuntar(llamar("ana", "post", ruta), contenedor, "grande.pdf", "application/pdf").expect(413);
  await adjuntar(llamar("ana", "post", ruta), Buffer.alloc(31 * 1024 ** 2), "lote.pdf", "application/pdf").expect(413);
  const r = llamar("ana", "post", ruta);
  for (let n = 0; n < 4; n++) adjuntar(r, pdf, n + ".pdf", "application/pdf");
  await r.expect(413);
  const mixto = adjuntar(llamar("ana", "post", ruta), pdf, "correcto.pdf", "application/pdf");
  await adjuntar(mixto, pngPrueba, "incorrecto.pdf", "application/pdf").expect(415);
  const reducido = request(await crearApp({ pool, config: { ...config, adjuntos: { ...config.adjuntos, maxPorTarea: 1 } } }));
  await adjuntar(llamar("ana", "post", ruta, reducido), pdf, "sin-cupo.pdf", "application/pdf").expect(409);
  assert.deepEqual((await readdir(directorio)).sort(), antes.sort());
});

test("colisiones conservan bytes existentes y un fallo SQL compensa todo el lote", async () => {
  const choque = randomUUID();
  const nueva = randomUUID();
  const generadas = [choque, nueva];
  const almacen = await crearAlmacenAdjuntos(directorio, () => generadas.shift());
  const previo = Buffer.from("Archivo sintético preexistente");
  await writeFile(join(directorio, choque + ".bin"), previo, { flag: "wx" });
  const reservado = [];
  assert.equal(await almacen.guardar(pdf, (clave) => reservado.push(clave)), nueva);
  assert.deepEqual(reservado, [nueva]);
  assert.deepEqual(await readFile(join(directorio, choque + ".bin")), previo);
  const reporte = await auditarAdjuntos(pool, almacen);
  assert.deepEqual([reporte.huerfanos, reporte.purgados, reporte.faltantes], [2, 0, 0]);
  assert.equal((await auditarAdjuntos(pool, almacen, true)).purgados, 2);

  const antes = (await readdir(directorio)).sort();
  await pool.query(`CREATE FUNCTION public.taskflow_fallo_adjunto_qa() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.nombre='fallo-de-prueba.pdf' THEN RAISE EXCEPTION 'Fallo controlado'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fallo_adjunto_qa BEFORE INSERT ON public.archivos_adjuntos
      FOR EACH ROW EXECUTE FUNCTION public.taskflow_fallo_adjunto_qa()`);
  try {
    const solicitud = adjuntar(llamar("ana", "post", ruta), pdf, "primero-de-prueba.pdf", "application/pdf");
    await adjuntar(solicitud, pdf, "fallo-de-prueba.pdf", "application/pdf").expect(500);
    assert.deepEqual((await readdir(directorio)).sort(), antes);
    const { rows: [{ total }] } = await pool.query("SELECT count(*)::int AS total FROM public.archivos_adjuntos WHERE nombre=ANY($1::text[])",
      [["primero-de-prueba.pdf", "fallo-de-prueba.pdf"]]);
    assert.equal(total, 0);
    assert.equal((await auditarAdjuntos(pool, almacen)).huerfanos, 0);
  } finally {
    await pool.query("DROP TRIGGER fallo_adjunto_qa ON public.archivos_adjuntos; DROP FUNCTION public.taskflow_fallo_adjunto_qa()");
  }
});

test("el diagnóstico detecta contenido ausente o alterado y conserva sus metadatos", async () => {
  const fila = await subir("ana", "Integridad del documento.pdf");
  const { rows: [{ clave }] } = await pool.query("SELECT clave FROM public.archivos_adjuntos WHERE id=$1", [fila.id]);
  const rutaDisco = join(directorio, clave + ".bin");
  const apartado = join(directorio, clave + ".en-prueba");
  const almacen = await crearAlmacenAdjuntos(directorio);
  await rename(rutaDisco, apartado);
  try {
    await llamar("ana", "get", ruta + "/" + fila.id + "/descarga").expect(503);
    assert.equal((await auditarAdjuntos(pool, almacen, true)).faltantes, 1);
    await llamar("ana", "get", ruta + "/" + fila.id).expect(200);
  } finally {
    await rename(apartado, rutaDisco);
  }
  try {
    await writeFile(rutaDisco, Buffer.alloc(pdf.length));
    assert.equal((await auditarAdjuntos(pool, almacen, true)).incongruentes, 1);
  } finally {
    await writeFile(rutaDisco, pdf);
  }
  assert.equal((await auditarAdjuntos(pool, almacen)).incongruentes, 0);
});
