import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { claveDemo, configPruebas, confirmarAislamiento, correoDemo } from "./soporte.js";

const pool = crearPool();
const actores = {};
const p = "/proyectos/20000000-0000-4000-8000-000000000001";
const otro = "/proyectos/20000000-0000-4000-8000-000000000002";
const tareaDemo = (n) => "50000000-0000-4000-8000-" + String(n).padStart(12, "0");
let api;

function llamar(rol, metodo, url, datos) {
  const solicitud = api[metodo]("/api/v1" + url);
  if (rol) solicitud.set("Authorization", "Bearer " + actores[rol].accessToken);
  return datos ? solicitud.send(datos) : solicitud;
}

async function preparar(titulo) {
  const { body: { datos } } = await llamar("lider", "post", p + "/tareas", { titulo, responsableId: actores.ana.usuario.id }).expect(201);
  return { padre: datos, ruta: p + "/tareas/" + datos.id + "/subtareas" };
}

async function crear(ruta, titulo, rol = "lider") {
  const { body: { datos }, headers } = await llamar(rol, "post", ruta, { titulo, descripcion: "Descripción de prueba" }).expect(201);
  assert.equal(headers.location, "/api/v1" + ruta + "/" + datos.id);
  return datos;
}

async function consultar(ruta, rol = "lider") {
  return (await llamar(rol, "get", ruta).expect(200)).body.datos;
}

before(async () => {
  await confirmarAislamiento(pool);
  api = request(await crearApp({ pool, config: configPruebas() }));
  for (const [rol, alias] of [["admin", "admin"], ["lider", "elena"], ["ana", "ana"], ["omar", "omar"], ["sara", "sara"], ["miembro", "rafael"]]) {
    actores[rol] = (await llamar(null, "post", "/auth/login", { correo: correoDemo(alias), contrasena: claveDemo() }).expect(200)).body.datos;
  }
});
after(async () => pool.end());

test("CRUD, reordenamiento, versiones y baja lógica de subtareas", async () => {
  const { padre, ruta } = await preparar("Checklist CRUD");
  assert.deepEqual(await consultar(ruta), { subtareas: [], total: 0, completadas: 0, porcentaje: 0 });
  const primera = await crear(ruta, "  Revisar documentación  ");
  const segunda = await crear(ruta, "Ordenar materiales", "admin");
  assert.equal(primera.titulo, "Revisar documentación");
  assert.equal(primera.creadaPor.id, actores.lider.usuario.id);
  assert.ok(Number.isFinite(Date.parse(primera.creadaEn)));
  assert.deepEqual(await consultar(ruta + "/" + primera.id), primera);
  const url = ruta + "/" + primera.id;
  const { body: { datos: editada } } = await llamar("lider", "patch", url,
    { titulo: "Revisar referencias", descripcion: null, version: primera.version }).expect(200);
  assert.equal(editada.descripcion, null);
  assert.equal(editada.titulo, "Revisar referencias");
  await llamar("lider", "patch", url + "/posicion", { posicion: 3, version: editada.version }).expect(422);
  const { body: { datos: movida } } = await llamar("lider", "patch", url + "/posicion", { posicion: 2, version: editada.version }).expect(200);
  const { subtareas } = await consultar(ruta);
  assert.deepEqual(subtareas.map(({ id, posicion }) => [id, posicion]), [[segunda.id, 1], [primera.id, 2]]);
  await llamar("lider", "patch", ruta + "/" + segunda.id, { titulo: "Conflicto", version: segunda.version }).expect(409);
  await llamar("admin", "delete", url).query({ version: movida.version }).expect(204);
  await llamar("lider", "get", url).expect(404);
  assert.equal((await consultar(ruta)).total, 1);
  const { rows: [baja] } = await pool.query("SELECT eliminado_en IS NOT NULL AS retirada, posicion FROM public.subtareas WHERE id=$1", [primera.id]);
  assert.deepEqual(baja, { retirada: true, posicion: null });
  const historial = await consultar(p + "/tareas/" + padre.id + "/historial?limite=100");
  for (const accion of ["crear_subtarea", "editar_subtarea", "ordenar_subtarea", "eliminar_subtarea"]) {
    assert.ok(historial.some((h) => h.accion === accion && h.cambios.subtareaId === primera.id));
  }
});

test("cumplimiento parcial, total y reapertura conservan avance y estado de la tarea principal", async () => {
  const { padre, ruta } = await preparar("Checklist progreso interno");
  const antes = await consultar(p + "/avance");
  const filas = [];
  for (let i = 1; i <= 5; i++) filas.push(await crear(ruta, "Actividad " + i));
  const marcar = async (fila, completada, rol = "ana") => {
    const { body: { datos } } = await llamar(rol, "patch", ruta + "/" + fila.id + "/cumplimiento", { completada, version: fila.version }).expect(200);
    return datos;
  };
  for (let i = 0; i < 5; i++) {
    filas[i] = await marcar(filas[i], true);
    if (i === 2) {
      const parcial = await consultar(ruta, "ana");
      assert.deepEqual([parcial.total, parcial.completadas, parcial.porcentaje], [5, 3, 60]);
    }
  }
  assert.equal(filas[0].completadaPor.id, actores.ana.usuario.id);
  assert.ok(Number.isFinite(Date.parse(filas[0].completadaEn)));
  assert.deepEqual(await marcar(filas[0], true, "admin"), filas[0], "Repetir el estado mantiene autor y versión.");
  assert.equal((await consultar(ruta)).porcentaje, 100);
  const reabierta = await marcar(filas[0], false, "lider");
  assert.deepEqual([reabierta.completada, reabierta.completadaPor, reabierta.completadaEn], [false, null, null]);
  assert.equal((await consultar(ruta)).porcentaje, 80);
  assert.deepEqual(await consultar(p + "/avance"), antes);
  const principal = await consultar(p + "/tareas/" + padre.id);
  assert.deepEqual([principal.estado, principal.version], [padre.estado, padre.version]);
  const tablero = await consultar(p + "/kanban?limite=100", "ana");
  const tarjeta = tablero.columnas.flatMap((c) => c.tareas).find((t) => t.id === padre.id);
  assert.deepEqual(tarjeta.resumenSubtareas, { total: 5, completadas: 4 });
  const { rows } = await pool.query("SELECT accion, actor_id FROM public.bitacora_actividades WHERE entidad_id=$1 AND entidad='subtarea' ORDER BY id", [filas[0].id]);
  assert.deepEqual(rows, [{ accion: "crear_subtarea", actor_id: actores.lider.usuario.id },
    { accion: "completar_subtarea", actor_id: actores.ana.usuario.id }, { accion: "reabrir_subtarea", actor_id: actores.lider.usuario.id }]);
});

test("ámbito de proyecto y tarea, perfiles ordinarios, archivo y validaciones", async () => {
  const { padre, ruta } = await preparar("Checklist alcance y validación");
  const fila = await crear(ruta, "Revisar permisos");
  const url = ruta + "/" + fila.id;
  await llamar(null, "get", ruta).expect(401);
  await llamar("sara", "get", ruta).expect(404);
  await llamar("omar", "get", url).expect(404);
  await llamar("miembro", "get", ruta).expect(404);
  await llamar("admin", "get", url.replace(p, otro)).expect(404);
  await llamar("admin", "get", url.replace(padre.id, tareaDemo(2))).expect(404);
  await llamar("admin", "get", ruta + "/uuid-invalido").expect(422);
  await llamar("ana", "get", url).expect(200);
  await llamar("ana", "post", ruta, { titulo: "Alta sin permiso" }).expect(403);
  await llamar("ana", "patch", url, { titulo: "Edición sin permiso", version: fila.version }).expect(403);
  await llamar("ana", "delete", url).query({ version: fila.version }).expect(403);
  await llamar("ana", "patch", url + "/posicion", { posicion: 1, version: fila.version }).expect(403);
  await llamar("omar", "patch", url + "/cumplimiento", { completada: true, version: fila.version }).expect(404);
  await llamar("lider", "post", ruta, { titulo: "   " }).expect(422);
  await llamar("lider", "post", ruta, { titulo: "a".repeat(121) }).expect(422);
  await llamar("lider", "patch", url + "/cumplimiento", { completada: "true", version: fila.version }).expect(422);
  await llamar("ana", "patch", url + "/cumplimiento", { completada: true, version: fila.version, completadaPor: actores.admin.usuario.id }).expect(422);
  await llamar("lider", "patch", p + "/tareas/" + padre.id + "/archivo", { archivada: true, version: padre.version }).expect(200);
  await llamar("lider", "get", ruta).expect(200);
  await llamar("ana", "get", ruta).expect(404);
  await llamar("admin", "patch", url + "/cumplimiento", { completada: true, version: fila.version }).expect(409);
});
