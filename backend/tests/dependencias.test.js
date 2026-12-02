import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const pool = crearPool();
const p = "/proyectos/20000000-0000-4000-8000-000000000001";
const otraTarea = "50000000-0000-4000-8000-000000000025";
const sesiones = {};
let api, config;
const ruta = (id) => `${p}/tareas/${id}`;
const deps = (id) => ruta(id) + "/dependencias";

function llamar(rol, metodo, url, cliente = api) {
  const r = cliente[metodo]("/api/v1" + url);
  return rol ? r.set("Authorization", "Bearer " + sesiones[rol].accessToken) : r;
}

const alta = (dependiente, predecesora, rol = "elena") => llamar(rol, "post", deps(dependiente.id)).send({ predecesoraId: predecesora.id });
const baja = (dependiente, relacion) => llamar("elena", "delete", deps(dependiente.id) + "/" + relacion.id).expect(204);
const leer = async (url, rol = "elena", cliente = api) => (await llamar(rol, "get", url, cliente).expect(200)).body.datos;

async function crear(titulo, rol) {
  return (await llamar("elena", "post", p + "/tareas").send({ titulo, responsableId: rol ? sesiones[rol].usuario.id : null }).expect(201)).body.datos;
}

async function mover(tarea, estado, rol = "elena", codigo = 200) {
  const { version } = await leer(ruta(tarea.id), rol);
  const { body } = await llamar(rol, "patch", ruta(tarea.id) + "/estado").send({ estado, version }).expect(codigo);
  return body;
}

before(async () => {
  await confirmarAislamiento(pool);
  config = configPruebas();
  api = request(await crearApp({ pool, config }));
  for (const alias of ["elena", "ana", "omar", "sara", "admin"]) {
    sesiones[alias] = (await llamar(null, "post", "/auth/login").send({ correo: correoDemo(alias), contrasena: claveDemo() }).expect(200)).body.datos;
  }
});
after(async () => pool.end());

test("varias predecesoras, desbloqueo, reapertura, Kanban y avance oficial", async () => {
  const a = await crear("Diseñar esquema de dependencia", "omar");
  const b = await crear("Preparar recursos de dependencia", "ana");
  const c = await crear("Completar entrega dependiente", "ana");
  const progreso = await leer(p + "/avance");
  await alta(c, a).expect(201);
  const { body: { datos: vinculo } } = await alta(c, b).expect(201);
  assert.deepEqual(await leer(p + "/avance"), progreso);
  const vista = await leer(deps(c.id), "ana");
  assert.deepEqual([vista.pendientes, vista.predecesorasReservadas, vista.predecesoras.map((t) => t.id)], [2, 1, [b.id]]);
  assert.ok(!JSON.stringify(vista).includes(a.id));
  assert.equal((await leer(deps(a.id))).sucesoras[0].id, c.id);
  assert.equal((await mover(c, "en_proceso", "ana", 409)).codigo, "TAREA_BLOQUEADA");
  assert.equal((await mover(c, "finalizado", "ana", 409)).codigo, "TAREA_BLOQUEADA");
  await mover(a, "finalizado");
  assert.equal((await leer(deps(c.id))).pendientes, 1);
  await mover(b, "finalizado");
  const nuevo = await leer(p + "/avance");
  assert.deepEqual([nuevo.activas, nuevo.finalizadas], [progreso.activas, progreso.finalizadas + 2]);
  const reiniciado = request(await crearApp({ pool, config }));
  assert.equal((await leer(deps(c.id), "ana", reiniciado)).pendientes, 0);
  const tablero = await leer(p + "/kanban?limite=100", "ana");
  assert.equal(tablero.columnas.flatMap((columna) => columna.tareas).find((t) => t.id === c.id).dependencias.pendientes, 0);
  await mover(c, "en_proceso", "ana");
  assert.equal((await mover(b, "pendiente", "ana", 409)).codigo, "SUCESORAS_INICIADAS");
  await mover(c, "finalizado", "ana");
  assert.equal((await mover(b, "pendiente", "ana", 409)).codigo, "SUCESORAS_INICIADAS");
  await mover(c, "pendiente", "ana");
  await mover(b, "pendiente", "ana");
  assert.equal((await leer(deps(c.id))).pendientes, 1);
  await baja(c, vinculo);
  assert.equal((await leer(deps(c.id))).pendientes, 0);
  const { rows } = await pool.query(`SELECT accion FROM public.historial_tareas WHERE tarea_id=$1
    AND accion IN ('bloquear_tarea_dependencia','desbloquear_tarea_dependencia') ORDER BY id`, [c.id]);
  assert.deepEqual(rows.map((fila) => fila.accion), ["bloquear_tarea_dependencia", "desbloquear_tarea_dependencia", "bloquear_tarea_dependencia", "desbloquear_tarea_dependencia"]);
});

test("unicidad, ciclos directos e indirectos, ámbito y permisos", async () => {
  const a = await crear("Planificar ciclo A", "ana");
  const b = await crear("Planificar ciclo B");
  const c = await crear("Planificar ciclo C");
  assert.equal((await alta(a, a).expect(422)).body.codigo, "DEPENDENCIA_PROPIA");
  await alta(a, { id: otraTarea }).expect(404);
  await alta(a, b, "ana").expect(403);
  await llamar(null, "get", deps(a.id)).expect(401);
  await llamar("sara", "get", deps(a.id)).expect(404);
  await llamar("ana", "get", deps(b.id)).expect(404);
  const { body: { datos: relacion } } = await alta(a, b).expect(201);
  assert.equal((await alta(a, b).expect(409)).body.codigo, "DEPENDENCIA_DUPLICADA");
  assert.equal((await alta(b, a).expect(409)).body.codigo, "DEPENDENCIA_CICLICA");
  await alta(b, c).expect(201);
  assert.equal((await alta(c, a).expect(409)).body.codigo, "DEPENDENCIA_CICLICA");
  await llamar("elena", "delete", deps(b.id) + "/" + relacion.id).expect(404);
  await llamar("ana", "delete", deps(a.id) + "/" + relacion.id).expect(403);
  const panel = await leer(deps(a.id), "ana");
  assert.deepEqual(panel.predecesoras, []);
  assert.equal(panel.pendientes, 1);
});

test("reglas de archivo y baja de ambos extremos y creación solo en pendiente", async () => {
  const a = await crear("Conservar tarea predecesora");
  const b = await crear("Conservar tarea dependiente");
  const c = await crear("Validar estado previo de dependencia");
  const { body: { datos: relacion } } = await alta(b, a).expect(201);
  await mover(c, "en_proceso");
  assert.equal((await alta(c, a).expect(409)).body.codigo, "DEPENDIENTE_INICIADA");
  await mover(c, "finalizado");
  await alta(c, a).expect(409);
  for (const tarea of [a, b]) {
    const { version } = await leer(ruta(tarea.id));
    const archivo = await llamar("elena", "patch", ruta(tarea.id) + "/archivo").send({ archivada: true, version }).expect(409);
    assert.equal(archivo.body.codigo, "TAREA_VINCULADA");
    await llamar("elena", "delete", ruta(tarea.id)).query({ version }).expect(409);
  }
  await baja(b, relacion);
  const { version } = await leer(ruta(a.id));
  const { body } = await llamar("elena", "patch", ruta(a.id) + "/archivo").send({ archivada: true, version }).expect(200);
  await alta(b, a).expect(409);
  await llamar("elena", "delete", ruta(a.id)).query({ version: body.datos.version }).expect(204);
  await alta(b, a).expect(404);
});

test("mutaciones concurrentes no cierran ciclos ni saltan la regla de arranque", async () => {
  const a = await crear("Concurrencia de ciclo A");
  const b = await crear("Concurrencia de ciclo B");
  const resultados = await Promise.all([alta(a, b), alta(b, a)]);
  assert.deepEqual(resultados.map((r) => r.status).sort(), [201, 409]);
  assert.equal(resultados.find((r) => r.status === 409).body.codigo, "DEPENDENCIA_CICLICA");
  const c = await crear("Concurrencia de arranque");
  const [vinculo, estado] = await Promise.all([
    alta(c, a), llamar("elena", "patch", ruta(c.id) + "/estado").send({ estado: "en_proceso", version: c.version }),
  ]);
  assert.ok((vinculo.status === 201 && estado.status === 409) || (vinculo.status === 409 && estado.status === 200));
  const vigente = await leer(ruta(c.id));
  const relaciones = await leer(deps(c.id));
  assert.ok(vigente.estado === "pendiente" ? relaciones.pendientes === 1 : relaciones.pendientes === 0);
});
