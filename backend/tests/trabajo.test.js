import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool } from "../src/config/postgres.js";
import { confirmarAislamiento, configPruebas, claveDemo, correoDemo } from "./soporte.js";

const pool = crearPool();
const actores = {};
let api, fecha;
const base = "/api/v1";
const proyectoDemo = (n) => "20000000-0000-4000-8000-00000000000" + n;
const equipoDemo = (n) => "30000000-0000-4000-8000-00000000000" + n;
const tareaDemo = (n) => "50000000-0000-4000-8000-" + String(n).padStart(12, "0");
const p = (id) => "/proyectos/" + id;
const t = (proyecto, tarea) => p(proyecto) + "/tareas/" + tarea;

function llamar(rol, metodo, url, datos) {
  const r = api[metodo](base + url);
  if (rol) r.set("Authorization", "Bearer " + actores[rol].token);
  if (datos) r.send(datos);
  return r;
}

const datosProyecto = (nombre = "Proyecto de prueba") => ({
  nombre, descripcion: "Proyecto para la integración aislada", fechaInicio: fecha.antes,
  fechaFin: fecha.despues, liderId: actores.lider.id,
});

async function crearProyecto(nombre) {
  return (await llamar("admin", "post", "/proyectos", datosProyecto(nombre)).expect(201)).body.datos;
}

async function incorporar(proyectoId, rol, equipoId = null) {
  const ruta = p(proyectoId) + (equipoId ? "/equipos/" + equipoId : "") + "/integrantes";
  return llamar("lider", "post", ruta, { usuarioId: actores[rol].id }).expect(201);
}

async function crearTarea(proyectoId, entrada = {}) {
  return (await llamar("lider", "post", p(proyectoId) + "/tareas", { titulo: "Tarea de prueba", ...entrada })
    .expect(201)).body.datos;
}

async function mover(proyectoId, tarea, estado, posicion, rol = "lider") {
  return (await llamar(rol, "patch", t(proyectoId, tarea.id) + "/estado", {
    estado, version: tarea.version, ...(posicion !== undefined && { posicion }),
  }).expect(200)).body.datos;
}

before(async () => {
  await confirmarAislamiento(pool);
  api = request(await crearApp({ pool, config: configPruebas() }));
  for (const [rol, alias] of [["admin", "admin"], ["lider", "elena"], ["otroLider", "rafael"], ["colab", "ana"], ["externo", "sara"], ["omar", "omar"]]) {
    const { body: { datos } } = await api.post(base + "/auth/login")
      .send({ correo: correoDemo(alias), contrasena: claveDemo() }).expect(200);
    actores[rol] = { id: datos.usuario.id, token: datos.accessToken };
  }
  const { rows: [dias] } = await pool.query(
    "SELECT (hoy-30)::text AS antes,(hoy+40)::text AS despues,(hoy-1)::text AS ayer," +
    "hoy::text,(hoy+2)::text AS pronto,(hoy+8)::text AS fuera FROM (SELECT " +
    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Tegucigalpa')::date AS hoy) f",
  );
  fecha = dias;
});
after(async () => pool.end());

test("el listado con resumen agrupa la página visible y coincide con el avance individual", async () => {
  const ruta = "/proyectos?resumen=true&limite=1";
  const { body: primera } = await llamar("colab", "get", ruta).expect(200);
  assert.equal(primera.datos.length, 1);
  const [proyecto] = primera.datos;
  assert.equal(proyecto.id, proyectoDemo(1));
  const [{ body: { datos: avance } }, { body: { datos: lider } }] = await Promise.all([
    llamar("colab", "get", p(proyecto.id) + "/avance").expect(200),
    llamar("colab", "get", p(proyecto.id) + "/integrantes/" + proyecto.liderId).expect(200),
  ]);
  assert.deepEqual(proyecto.avance, avance);
  assert.equal(proyecto.lider, lider.nombre);
  const { body: vacia } = await llamar("colab", "get", ruta + "&pagina=999").expect(200);
  assert.deepEqual(vacia.datos, []);
  assert.equal(vacia.paginacion.total, primera.paginacion.total);
  const { body: sencilla } = await llamar("colab", "get", "/proyectos?resumen=false&limite=1").expect(200);
  assert.equal("avance" in sencilla.datos[0], false);
  await llamar("colab", "get", "/proyectos?resumen=1").expect(422);
});

test("el directorio de incorporación solo muestra cuentas elegibles al gestor del proyecto", async () => {
  const proyecto = await crearProyecto("Directorio limitado de incorporación");
  await incorporar(proyecto.id, "colab");
  const ruta = p(proyecto.id) + "/candidatos";
  await llamar("colab", "get", ruta).expect(403);
  await llamar("externo", "get", ruta).expect(404);
  const { body } = await llamar("lider", "get", ruta + "?buscar=OMAR&limite=1").expect(200);
  assert.deepEqual(body.datos, [{ usuarioId: actores.omar.id, nombre: "Omar Demo" }]);
  assert.equal(body.paginacion.total, 1);
  await incorporar(proyecto.id, "omar");
  const { body: sinCandidato } = await llamar("admin", "get", ruta + "?buscar=Omar").expect(200);
  assert.equal(sinCandidato.paginacion.total, 0);
});

test("calendario, próximas entregas y actividades personales aplican alcance y fechas", async () => {
  const proyecto = await crearProyecto("Calendario de entregas");
  await incorporar(proyecto.id, "colab");
  const propia = await crearTarea(proyecto.id, { responsableId: actores.colab.id, fechaVencimiento: fecha.pronto });
  await crearTarea(proyecto.id, { responsableId: actores.colab.id });
  const ajena = await crearTarea(proyecto.id, { responsableId: actores.lider.id, fechaVencimiento: fecha.pronto });
  const rango = "?desdeVencimiento=" + fecha.hoy + "&hastaVencimiento=" + fecha.pronto;
  const { body: personal } = await llamar("colab", "get", "/tareas/calendario" + rango).expect(200);
  assert.ok(personal.datos.some((tarea) => tarea.id === propia.id));
  assert.ok(!personal.datos.some((tarea) => tarea.id === ajena.id));
  const { body: calendario } = await llamar("lider", "get", p(proyecto.id) + "/tareas/calendario" + rango).expect(200);
  assert.deepEqual(new Set(calendario.datos.map((tarea) => tarea.id)), new Set([propia.id, ajena.id]));
  await llamar("externo", "get", p(proyecto.id) + "/tareas/calendario").expect(404);
  const { body: proximas } = await llamar("colab", "get", "/tareas/proximas-entregas").expect(200);
  assert.equal(proximas.datos.total, proximas.paginacion.total);
  assert.equal(proximas.datos.dias, 7);
  assert.ok(proximas.datos.tareas.some((tarea) => tarea.id === propia.id));
  await mover(proyecto.id, propia, "en_proceso", undefined, "colab");
  const ruta = "/actividades/mias?proyectoId=" + proyecto.id;
  const { body: actividad } = await llamar("colab", "get", ruta).expect(200);
  assert.equal(actividad.paginacion.total, 1);
  assert.equal(actividad.datos[0].actorId, actores.colab.id);
  assert.equal(actividad.datos[0].entidadId, propia.id);
  const { body: externa } = await llamar("externo", "get", ruta).expect(200);
  assert.equal(externa.paginacion.total, 0);
});

test("notificaciones persistentes, privadas, idempotentes y limitadas a asignación vigente", async () => {
  const proyecto = await crearProyecto("Avisos internos");
  await incorporar(proyecto.id, "colab");
  await incorporar(proyecto.id, "externo");
  let tarea = await crearTarea(proyecto.id, { responsableId: actores.colab.id });
  tarea = (await llamar("lider", "patch", t(proyecto.id, tarea.id), { version: tarea.version, prioridad: "alta" })
    .expect(200)).body.datos;
  tarea = await mover(proyecto.id, tarea, "en_proceso");
  const { body: bandeja } = await llamar("colab", "get", "/notificaciones?leida=false").expect(200);
  const avisos = bandeja.datos.filter((aviso) => aviso.tareaId === tarea.id);
  assert.deepEqual(avisos.map((aviso) => aviso.tipo), ["estado", "cambio", "asignacion"]);
  const ruta = "/notificaciones/" + avisos[0].id + "/lectura";
  await llamar("externo", "patch", ruta).expect(404);
  await llamar("admin", "patch", ruta).expect(404);
  const { body: primera } = await llamar("colab", "patch", ruta).expect(200);
  const { body: segunda } = await llamar("colab", "patch", ruta).expect(200);
  assert.equal(primera.datos.leidaEn, segunda.datos.leidaEn);
  assert.ok(primera.datos.leidaEn);
  const { body: historial } = await llamar("colab", "get", "/notificaciones?leida=true").expect(200);
  assert.ok(historial.datos.some((aviso) => aviso.id === avisos[0].id));
  await llamar("lider", "patch", t(proyecto.id, tarea.id), { version: tarea.version, responsableId: actores.externo.id }).expect(200);
  await llamar("colab", "patch", ruta).expect(404);
  const { body: nuevo } = await llamar("externo", "get", "/notificaciones").expect(200);
  assert.equal(nuevo.datos.find((aviso) => aviso.tareaId === tarea.id).tipo, "asignacion");
  const { rows: [registro] } = await pool.query("SELECT count(*)::int AS total FROM public.notificaciones WHERE tarea_id=$1", [tarea.id]);
  assert.equal(registro.total, 4);
});

test("CRUD de proyecto, versiones, archivo, restauración y baja controlada", async () => {
  const proyecto = await crearProyecto("Proyecto de ciclo de vida");
  const ruta = p(proyecto.id);
  assert.equal(proyecto.version, 1);
  await llamar("lider", "get", ruta).expect(200);
  await llamar("colab", "get", ruta).expect(404);
  await llamar("lider", "post", "/proyectos", datosProyecto()).expect(403);
  await llamar("admin", "delete", ruta + "?version=1").expect(409);
  await llamar("lider", "patch", ruta, { nombre: "Proyecto revisado", version: 1 }).expect(200);
  await llamar("lider", "patch", ruta, { nombre: "Copia obsoleta", version: 1 }).expect(409);
  const archivado = (await llamar("lider", "patch", ruta + "/archivo", { archivado: true, version: 2 })
    .expect(200)).body.datos;
  assert.equal(archivado.estado, "archivado");
  await llamar("lider", "post", ruta + "/tareas", { titulo: "No procede" }).expect(409);
  await llamar("lider", "delete", ruta + "?version=3").expect(403);
  await llamar("lider", "patch", ruta + "/archivo", { archivado: false, version: 3 }).expect(200);
  await llamar("admin", "patch", ruta + "/archivo", { archivado: true, version: 4 }).expect(200);
  await llamar("admin", "delete", ruta + "?version=5").expect(204);
  await llamar("admin", "get", ruta).expect(404);
});

test("dirección elegible, transferida por administrador y consultable por búsqueda y filtros", async () => {
  const nuevo = await crearProyecto("Validación O'Brien de dirección");
  const direccion = p(nuevo.id) + "/direccion";
  await llamar("lider", "patch", direccion, { liderId: actores.otroLider.id, version: 1 }).expect(403);
  await llamar("admin", "patch", direccion, { liderId: actores.colab.id, version: 1 }).expect(409);
  await llamar("admin", "patch", direccion, { liderId: actores.otroLider.id, version: 1 }).expect(200);
  await llamar("lider", "get", p(nuevo.id)).expect(200);
  await llamar("lider", "patch", p(nuevo.id), { version: 2, nombre: "Sin permiso" }).expect(403);
  await llamar("otroLider", "patch", p(nuevo.id), { version: 2, descripcion: "Dirección confirmada" }).expect(200);
  const r = await llamar("admin", "get", "/proyectos").query({
    buscar: "O'Brien", liderId: actores.otroLider.id, limite: 1, pagina: 1, orden: "inicio",
  }).expect(200);
  assert.equal(r.body.paginacion.total, 1);
  assert.equal(r.body.datos[0].id, nuevo.id);
  await llamar("admin", "get", "/proyectos").query({ estado: "archivado", pagina: 2, limite: 1 }).expect(200);
});

test("fechas estrictas, texto, entradas omitidas y porcentaje no editable", async () => {
  await llamar("admin", "post", "/proyectos", { ...datosProyecto(), fechaInicio: "2026-02-30" }).expect(422);
  await llamar("admin", "post", "/proyectos", { ...datosProyecto(), fechaInicio: fecha.despues, fechaFin: fecha.antes }).expect(422);
  const proyecto = await crearProyecto();
  const primerAvance = await llamar("lider", "get", p(proyecto.id) + "/avance").expect(200);
  assert.equal(primerAvance.body.datos.porcentaje, 0);
  await llamar("admin", "patch", p(proyecto.id), { version: 1, porcentaje: 80 }).expect(422);
  await llamar("lider", "post", p(proyecto.id) + "/tareas", { titulo: "Fecha fuera", fechaVencimiento: "2100-01-01" }).expect(422);
  await llamar("lider", "post", p(proyecto.id) + "/tareas", { titulo: "Fecha inversa", fechaInicio: fecha.pronto, fechaVencimiento: fecha.hoy }).expect(422);
  await llamar("lider", "post", p(proyecto.id) + "/tareas", { titulo: "Dato inválido", responsableId: 5 }).expect(422);
  await crearTarea(proyecto.id, { fechaVencimiento: fecha.pronto });
  await llamar("lider", "patch", p(proyecto.id), { version: 1, fechaFin: fecha.hoy }).expect(409);
  await llamar("lider", "get", p(proyecto.id) + "/tareas").query({ desdeVencimiento: fecha.pronto, hastaVencimiento: fecha.hoy }).expect(422);
});

test("equipos CRUD, líder del proyecto, duplicados, búsqueda y baja lógica", async () => {
  const proyecto = await crearProyecto();
  const url = p(proyecto.id) + "/equipos";
  const alta = await llamar("lider", "post", url, { nombre: "Diseño Álfa", descripcion: "Descripción" }).expect(201);
  const equipo = alta.body.datos;
  const ruta = url + "/" + equipo.id;
  assert.equal(equipo.liderId, actores.lider.id);
  assert.equal(alta.headers.location, base + ruta);
  await llamar("lider", "post", url, { nombre: "diseño álfa" }).expect(409);
  await llamar("lider", "patch", ruta, { nombre: "Diseño Beta", descripcion: null }).expect(200);
  await llamar("lider", "get", ruta).expect(200);
  await incorporar(proyecto.id, "colab");
  await incorporar(proyecto.id, "colab", equipo.id);
  const filtrados = await llamar("colab", "get", url).query({ buscar: "beta", integranteId: actores.colab.id, limite: 1 }).expect(200);
  assert.deepEqual(filtrados.body.datos.map(({ id }) => id), [equipo.id]);
  await llamar("lider", "delete", ruta).expect(204);
  await llamar("lider", "get", ruta).expect(404);
  await llamar("colab", "get", p(proyecto.id) + "/integrantes/" + actores.colab.id).expect(200);
});

test("membresías de proyecto y equipo rechazan duplicados, inactivos y cuentas externas", async () => {
  const proyecto = await crearProyecto();
  const root = p(proyecto.id);
  const equipo = (await llamar("lider", "post", root + "/equipos", { nombre: "Grupo A" }).expect(201)).body.datos;
  const miembros = root + "/equipos/" + equipo.id + "/integrantes";
  await llamar("lider", "post", miembros, { usuarioId: actores.externo.id }).expect(409);
  await incorporar(proyecto.id, "colab");
  await llamar("lider", "post", root + "/integrantes", { usuarioId: actores.colab.id }).expect(409);
  await incorporar(proyecto.id, "colab", equipo.id);
  await llamar("lider", "post", miembros, { usuarioId: actores.colab.id }).expect(409);
  const r = await llamar("colab", "get", miembros).query({ buscar: "Ana", pagina: 1, limite: 1 }).expect(200);
  assert.equal(r.body.datos[0].usuarioId, actores.colab.id);
  assert.equal(r.body.datos[0].correo, undefined);
  await llamar("colab", "get", miembros + "/" + actores.colab.id).expect(200);
  await llamar("lider", "delete", miembros + "/" + actores.colab.id).expect(204);
  await llamar("colab", "get", miembros).expect(404);
  const { body: { datos: cuenta } } = await llamar("admin", "post", "/usuarios", {
    correo: correoDemo(randomUUID()), nombre: "Cuenta para desactivar", rol: "colaborador", contrasena: claveDemo(),
  }).expect(201);
  await llamar("admin", "patch", "/usuarios/" + cuenta.id + "/activacion", { activo: false }).expect(200);
  await llamar("lider", "post", root + "/integrantes", { usuarioId: cuenta.id }).expect(409);
});

test("retiro de proyecto hace rollback con tareas asignadas y conserva historia luego de reasignar", async () => {
  const proyecto = await crearProyecto();
  const root = p(proyecto.id);
  const equipo = (await llamar("lider", "post", root + "/equipos", { nombre: "Retiro" }).expect(201)).body.datos;
  await incorporar(proyecto.id, "colab");
  await incorporar(proyecto.id, "colab", equipo.id);
  const tarea = await crearTarea(proyecto.id, { responsableId: actores.colab.id });
  const url = root + "/integrantes/" + actores.colab.id;
  const equipoUrl = root + "/equipos/" + equipo.id + "/integrantes/" + actores.colab.id;
  await llamar("lider", "delete", url).expect(409);
  await llamar("lider", "get", equipoUrl).expect(200);
  await llamar("lider", "patch", t(proyecto.id, tarea.id), { responsableId: null, version: tarea.version }).expect(200);
  await llamar("lider", "delete", url).expect(204);
  await llamar("lider", "get", equipoUrl).expect(404);
  await llamar("colab", "get", root).expect(404);
  const h = await llamar("lider", "get", t(proyecto.id, tarea.id) + "/historial").query({ accion: "editar" }).expect(200);
  assert.deepEqual(h.body.datos[0].cambios.responsableId, { anterior: actores.colab.id, nuevo: null });
  await incorporar(proyecto.id, "colab");
});

test("tareas CRUD, reasignación, prioridad, validación y ventanas de vencimiento", async () => {
  const proyecto = await crearProyecto();
  const root = p(proyecto.id);
  await incorporar(proyecto.id, "colab");
  await incorporar(proyecto.id, "omar");
  await llamar("lider", "post", root + "/tareas", { titulo: "No autorizada", responsableId: actores.externo.id }).expect(409);
  const vencida = await crearTarea(proyecto.id, { titulo: "Tarea O'Brien", responsableId: actores.colab.id, fechaVencimiento: fecha.ayer });
  const proxima = await crearTarea(proyecto.id, { titulo: "Próxima", responsableId: actores.colab.id, fechaVencimiento: fecha.pronto });
  await crearTarea(proyecto.id, { titulo: "Futura", responsableId: actores.colab.id, fechaVencimiento: fecha.fuera });
  const url = t(proyecto.id, vencida.id);
  await llamar("colab", "get", url).expect(200);
  await llamar("colab", "patch", url, { version: 1, prioridad: "urgente" }).expect(403);
  const r = await llamar("lider", "get", root + "/tareas").query({ buscar: "O'Brien", vencimiento: "vencida" }).expect(200);
  assert.deepEqual(r.body.datos.map(({ id }) => id), [vencida.id]);
  const m = await llamar("colab", "get", "/tareas/mias").query({
    vencimiento: "proxima", hastaVencimiento: fecha.pronto, limite: 100,
  }).expect(200);
  assert.ok(m.body.datos.some(({ id }) => id === proxima.id));
  assert.ok(m.body.datos.every((fila) => fila.responsableId === actores.colab.id));
  const edit = (await llamar("lider", "patch", url, {
    version: 1, titulo: "Revisada", descripcion: "Texto nuevo", prioridad: "urgente", responsableId: actores.omar.id,
  }).expect(200)).body.datos;
  assert.equal(edit.prioridad, "urgente");
  await llamar("colab", "get", url).expect(404);
  await llamar("omar", "get", url).expect(200);
  await llamar("lider", "delete", url + "?version=2").expect(204);
  await llamar("lider", "get", url).expect(404);
});

test("usar identificadores de otro proyecto no permite leer ni modificar tareas, equipos o comentarios", async () => {
  await llamar("colab", "get", p(proyectoDemo(2))).expect(404);
  await llamar("colab", "get", p(proyectoDemo(1)) + "/equipos/" + equipoDemo(2)).expect(404);
  await llamar("colab", "get", t(proyectoDemo(1), tareaDemo(30))).expect(404);
  await llamar("admin", "get", t(proyectoDemo(1), tareaDemo(30))).expect(404);
  await llamar("colab", "patch", t(proyectoDemo(1), tareaDemo(1)) + "/estado", { estado: "finalizado", version: 1 }).expect(404);
  const propia = t(proyectoDemo(1), tareaDemo(2));
  const ajena = t(proyectoDemo(2), tareaDemo(26));
  const { body: { datos: comentario } } = await llamar("otroLider", "post", ajena + "/comentarios", { texto: "Comentario privado" }).expect(201);
  await llamar("colab", "get", propia + "/comentarios/" + comentario.id).expect(404);
  await llamar("colab", "patch", propia + "/comentarios/" + comentario.id, { texto: "No procede" }).expect(404);
});

test("Kanban persiste el orden, versiones y reasignación de posiciones con historial", async () => {
  const proyecto = await crearProyecto();
  await incorporar(proyecto.id, "colab");
  const a = await crearTarea(proyecto.id, { titulo: "Tarjeta A", responsableId: actores.colab.id });
  const b = await crearTarea(proyecto.id, { titulo: "Tarjeta B" });
  const c = await crearTarea(proyecto.id, { titulo: "Tarjeta C" });
  const reordenada = await mover(proyecto.id, c, "pendiente", 1);
  assert.equal(reordenada.posicion, 1);
  const url = p(proyecto.id) + "/kanban";
  let tablero = (await llamar("lider", "get", url).expect(200)).body.datos.columnas;
  assert.deepEqual(tablero[0].tareas.map(({ id, posicion }) => [id, posicion]), [[c.id, 1], [a.id, 2], [b.id, 3]]);
  const propia = tablero[0].tareas[1];
  await llamar("colab", "patch", t(proyecto.id, a.id) + "/estado",
    { estado: "en_proceso", version: propia.version, posicion: 1 }).expect(403);
  await mover(proyecto.id, propia, "en_proceso", undefined, "colab");
  tablero = (await llamar("lider", "get", url).expect(200)).body.datos.columnas;
  assert.deepEqual(tablero[0].tareas.map(({ id, posicion }) => [id, posicion]), [[c.id, 1], [b.id, 2]]);
  assert.deepEqual(tablero[1].tareas.map(({ id, posicion }) => [id, posicion]), [[a.id, 1]]);
  const solo = (await llamar("colab", "get", url).query({ estado: "en_proceso" }).expect(200)).body.datos.columnas;
  assert.equal(solo.length, 1);
  assert.equal(solo[0].tareas[0].id, a.id);
  const { rows } = await pool.query("SELECT id, posicion FROM public.tareas WHERE proyecto_id=$1", [proyecto.id]);
  assert.equal(rows.find((fila) => fila.id === b.id).posicion, 2);
  const h = await llamar("lider", "get", t(proyecto.id, b.id) + "/historial").query({ accion: "ordenar" }).expect(200);
  assert.ok(h.body.datos.length >= 2);
});

test("Kanban resuelve dos escrituras simultáneas y rechaza una posición fuera de rango", async () => {
  const proyecto = await crearProyecto();
  const tarea = await crearTarea(proyecto.id);
  const url = t(proyecto.id, tarea.id) + "/estado";
  await llamar("lider", "patch", url, { estado: "en_proceso", version: 1, posicion: 999 }).expect(422);
  const respuestas = await Promise.all([
    llamar("admin", "patch", url, { estado: "en_proceso", version: 1 }),
    llamar("lider", "patch", url, { estado: "finalizado", version: 1 }),
  ]);
  assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
  assert.equal(respuestas.find((r) => r.status === 409).body.codigo, "VERSION_DESACTUALIZADA");
  const h = await llamar("lider", "get", t(proyecto.id, tarea.id) + "/historial").query({ accion: "estado" }).expect(200);
  assert.equal(h.body.paginacion.total, 1);
});

test("avance 0% y 100%, reapertura, archivos y bajas coinciden con las filas activas", async () => {
  const proyecto = await crearProyecto();
  const medir = async (activas, finalizadas, porcentaje) => {
    const r = await llamar("lider", "get", p(proyecto.id) + "/avance").expect(200);
    assert.deepEqual([r.body.datos.activas, r.body.datos.finalizadas, r.body.datos.porcentaje], [activas, finalizadas, porcentaje]);
    const sql = await pool.query("SELECT count(*)::int AS total FROM public.tareas WHERE proyecto_id=$1 " +
      "AND archivada_en IS NULL AND eliminada_en IS NULL", [proyecto.id]);
    assert.equal(sql.rows[0].total, activas);
  };
  await medir(0, 0, 0);
  const a = await crearTarea(proyecto.id);
  let b = await crearTarea(proyecto.id);
  let terminada = await mover(proyecto.id, a, "finalizado");
  assert.ok(terminada.finalizadaEn);
  await medir(2, 1, 50);
  const bActual = (await llamar("lider", "get", t(proyecto.id, b.id)).expect(200)).body.datos;
  b = await mover(proyecto.id, bActual, "finalizado");
  await medir(2, 2, 100);
  terminada = await mover(proyecto.id, terminada, "en_proceso");
  assert.equal(terminada.finalizadaEn, null);
  await medir(2, 1, 50);
  b = (await llamar("lider", "get", t(proyecto.id, b.id)).expect(200)).body.datos;
  await llamar("lider", "patch", t(proyecto.id, b.id) + "/archivo", { archivada: true, version: b.version }).expect(200);
  await medir(1, 0, 0);
  const archivadas = await llamar("lider", "get", p(proyecto.id) + "/tareas").query({ archivada: "true" }).expect(200);
  assert.equal(archivadas.body.datos[0].id, b.id);
  await llamar("lider", "patch", t(proyecto.id, b.id) + "/archivo", { archivada: false, version: b.version + 1 }).expect(200);
  await medir(2, 1, 50);
  await llamar("lider", "delete", t(proyecto.id, terminada.id) + "?version=" + terminada.version).expect(204);
  await medir(1, 1, 100);
});

test("comentarios como texto, edición propia, moderación y consulta paginada", async () => {
  const proyecto = await crearProyecto();
  await incorporar(proyecto.id, "colab");
  const tarea = await crearTarea(proyecto.id, { responsableId: actores.colab.id });
  const url = t(proyecto.id, tarea.id) + "/comentarios";
  await llamar("colab", "post", url, { texto: "   " }).expect(422);
  const texto = "Nota <b>como texto</b>";
  const creada = (await llamar("colab", "post", url, { texto }).expect(201)).body.datos;
  assert.equal(creada.texto, texto);
  assert.equal(creada.autorId, actores.colab.id);
  assert.ok(creada.creadoEn);
  const detalle = url + "/" + creada.id;
  await llamar("lider", "patch", detalle, { texto: "Edición ajena" }).expect(403);
  await llamar("colab", "patch", detalle, { texto: "Edición propia" }).expect(200);
  await llamar("colab", "get", detalle).expect(200);
  const lista = await llamar("lider", "get", url).query({ pagina: 1, limite: 1 }).expect(200);
  assert.equal(lista.body.datos[0].texto, "Edición propia");
  await llamar("lider", "delete", detalle).expect(422);
  await llamar("lider", "delete", detalle).query({ motivo: "Moderación académica" }).expect(204);
  await llamar("colab", "get", detalle).expect(404);
  const propia = (await llamar("colab", "post", url, { texto: "Otro comentario" }).expect(201)).body.datos;
  await llamar("colab", "delete", url + "/" + propia.id).expect(204);
});

test("bitácora e historial se consultan por ámbito, con permisos y sin escritura pública", async () => {
  const proyecto = await crearProyecto();
  await incorporar(proyecto.id, "colab");
  const tarea = await crearTarea(proyecto.id, { responsableId: actores.colab.id });
  await mover(proyecto.id, tarea, "finalizado", undefined, "colab");
  const root = p(proyecto.id);
  const b = await llamar("lider", "get", root + "/bitacora").query({ entidad: "tarea", limite: 3 }).expect(200);
  assert.ok(b.body.datos.some((evento) => evento.accion === "estado_tarea" && evento.actorId === actores.colab.id));
  await llamar("colab", "get", root + "/bitacora").expect(403);
  await llamar("otroLider", "get", root + "/bitacora").expect(404);
  await llamar("lider", "get", "/bitacora").expect(403);
  await llamar("admin", "get", "/bitacora").query({ proyectoId: proyecto.id, pagina: 1 }).expect(200);
  const h = t(proyecto.id, tarea.id) + "/historial";
  await llamar("colab", "get", h).expect(403);
  await llamar("lider", "get", h).expect(200);
  await llamar("lider", "post", h, { accion: "estado" }).expect(404);
});

test("un fallo al persistir bitácora revierte orden, versiones, estado e historial", async () => {
  const proyecto = await crearProyecto();
  const primera = await crearTarea(proyecto.id, { titulo: "Primera" });
  const segunda = await crearTarea(proyecto.id, { titulo: "Segunda" });
  const consulta = () => pool.query("SELECT id, posicion, version, estado_codigo FROM public.tareas WHERE proyecto_id=$1 ORDER BY id", [proyecto.id]);
  const antes = (await consulta()).rows;
  await pool.query(
    "CREATE FUNCTION public.rechazar_evento_prueba() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN " +
    "IF NEW.accion='estado_tarea' THEN RAISE EXCEPTION 'Fallo de bitácora inducido'; END IF; RETURN NEW; END; $$",
  );
  await pool.query("CREATE TRIGGER rechazo_prueba BEFORE INSERT ON public.bitacora_actividades " +
    "FOR EACH ROW EXECUTE FUNCTION public.rechazar_evento_prueba()");
  try {
    await llamar("lider", "patch", t(proyecto.id, primera.id) + "/estado", {
      estado: "en_proceso", version: primera.version,
    }).expect(500);
    assert.deepEqual((await consulta()).rows, antes);
    const h = await llamar("lider", "get", t(proyecto.id, primera.id) + "/historial").expect(200);
    assert.equal(h.body.paginacion.total, 1);
    assert.equal((await llamar("lider", "get", t(proyecto.id, segunda.id)).expect(200)).body.datos.posicion, 2);
  } finally {
    await pool.query("DROP TRIGGER rechazo_prueba ON public.bitacora_actividades");
    await pool.query("DROP FUNCTION public.rechazar_evento_prueba()");
  }
});
