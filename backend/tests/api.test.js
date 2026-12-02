import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { crearPool, enTransaccion } from "../src/config/postgres.js";
import { autorizarEquipo, autorizarProyecto, requerirSesion } from "../src/middlewares/autorizacion.js";
import { manejarErrores } from "../src/middlewares/errores.js";
import { crearAutenticacion } from "../src/services/auth.js";
import { provisionarPrimerAdmin } from "../src/services/cuentas.js";
import { validarAdministradorInicial } from "../src/validators/usuarios.js";
import { confirmarAislamiento, configPruebas, claveAleatoria, claveDemo, correoDemo } from "./soporte.js";

const base = "/api/v1";
const pool = crearPool();
const config = configPruebas();
const logs = [];
let api, admin, lider, colaborador;
const token = (req, valor) => req.set("Authorization", "Bearer " + valor);
const iniciar = (correo, contrasena = claveDemo(), cliente = api) =>
  cliente.post(base + "/auth/login").send({ correo, contrasena });
const cuentaPrueba = (nombre = "Cuenta de prueba", rol = "colaborador") => ({
  nombre, rol, correo: correoDemo(randomUUID()), contrasena: claveAleatoria(),
});
const alta = async (datos) =>
  (await token(api.post(base + "/usuarios"), admin).send(datos).expect(201)).body.datos;

before(async () => {
  await confirmarAislamiento(pool);
  api = request(await crearApp({ pool, config, registrar: (dato) => logs.push(dato) }));
  admin = (await iniciar(correoDemo("admin")).expect(200)).body.datos.accessToken;
  lider = (await iniciar(correoDemo("elena")).expect(200)).body.datos.accessToken;
  colaborador = (await iniciar(correoDemo("ana")).expect(200)).body.datos.accessToken;
});
after(async () => pool.end());

test("salud limita su respuesta y aplica cabeceras y CORS local", async () => {
  const respuesta = await api.get(base + "/salud").set("Origin", "http://127.0.0.1:5173").expect(200);
  assert.deepEqual(respuesta.body, { datos: { estado: "operativo" } });
  assert.equal(respuesta.headers["x-content-type-options"], "nosniff");
  assert.equal(respuesta.headers["x-powered-by"], undefined);
  assert.equal(respuesta.headers["cache-control"], "no-store");
  assert.equal(respuesta.headers["access-control-allow-origin"], "http://127.0.0.1:5173");
  assert.equal(respuesta.headers["access-control-allow-credentials"], undefined);
  await api.options(base + "/usuarios").set("Origin", "http://127.0.0.1:5173")
    .set("Access-Control-Request-Method", "POST").expect(204);
  const denegada = await api.get(base + "/salud").set("Origin", "https://otro.example.test").expect(403);
  assert.equal(denegada.headers["access-control-allow-origin"], undefined);
});

test("login normaliza correo, emite Bearer de 900 segundos y perfil mínimo", async () => {
  const r = await iniciar("  ADMIN@DEMO.TASKFLOW.TEST ").expect(200);
  const { accessToken, tipoToken, expiraEnSegundos, usuario } = r.body.datos;
  assert.equal(tipoToken, "Bearer");
  assert.equal(expiraEnSegundos, 900);
  const p = await token(api.get(base + "/auth/me"), accessToken).expect(200);
  assert.deepEqual(Object.keys(p.body.datos).sort(), ["correo", "id", "nombre", "rol"]);
  assert.deepEqual(p.body.datos, usuario);
});

test("la API de cuenta usa Bearer sin credenciales ambientales ni secretos de otras cuentas", async () => {
  const sesion = await iniciar(correoDemo("ana")).expect(200);
  assert.equal(sesion.headers["set-cookie"], undefined);
  const sinBearer = await api.get(base + "/auth/me").set("Cookie", "tema=oscuro").expect(401);
  assert.equal(sinBearer.headers["set-cookie"], undefined);
  const { body: { datos } } = await token(api.get(base + "/usuarios"), admin).expect(200);
  const campos = ["activo", "actualizadoEn", "correo", "creadoEn", "id", "nombre", "rol"];
  for (const usuario of datos) assert.deepEqual(Object.keys(usuario).sort(), campos);
  assert.ok(datos.length >= 8);
});

test("bcrypt conserva 72 bytes y rechaza valores más largos antes de persistir", async () => {
  const datos = { ...cuentaPrueba("Límite de contraseña"), contrasena: "á".repeat(36) };
  const cuenta = await alta(datos);
  const { rows: [privada] } = await pool.query("SELECT contrasena_hash FROM public.usuarios WHERE id=$1", [cuenta.id]);
  assert.match(privada.contrasena_hash, /^\$2[aby]\$12\$/);
  assert.notEqual(privada.contrasena_hash, datos.contrasena);
  assert.equal(await bcrypt.compare(datos.contrasena, privada.contrasena_hash), true);
  await iniciar(datos.correo, datos.contrasena).expect(200);
  const fuera = { ...cuentaPrueba(), contrasena: "á".repeat(37) };
  await token(api.post(base + "/usuarios"), admin).send(fuera).expect(422);
  const { rowCount } = await pool.query("SELECT id FROM public.usuarios WHERE correo=$1", [fuera.correo]);
  assert.equal(rowCount, 0);
});

test("campos de administración reservados y filtros repetidos se rechazan sin modificar datos", async () => {
  const datos = cuentaPrueba("Campos explícitos");
  await token(api.post(base + "/usuarios"), admin).send({ ...datos, activo: false }).expect(422);
  assert.equal((await pool.query("SELECT id FROM public.usuarios WHERE correo=$1", [datos.correo])).rowCount, 0);
  await token(api.get(base + "/proyectos?estado=activo&estado=archivado"), admin).expect(422);
  await token(api.get(base + "/usuarios?limite=1&limite=2"), admin).expect(422);
});

test("credenciales incorrectas y cuenta inexistente devuelven el mismo error público", async () => {
  const anterior = await iniciar(correoDemo("admin"), claveAleatoria()).expect(401);
  const inexistente = await iniciar(correoDemo("no-existe"), claveAleatoria()).expect(401);
  assert.equal(anterior.body.codigo, "CREDENCIALES_INVALIDAS");
  assert.equal(anterior.body.detail, inexistente.body.detail);
  assert.match(anterior.headers["content-type"], /application\/problem\+json/);
  assert.match(anterior.headers["www-authenticate"], /^Bearer/);
});

test("token ausente, inválido, firmado incorrectamente, expirado y sesión expirada", async () => {
  await api.get(base + "/auth/me").expect(401);
  await token(api.get(base + "/auth/me"), "token.no.valido").expect(401);
  const normal = jwt.decode(admin);
  const iat = Math.floor(Date.now() / 1000) - 1000;
  const crear = (secreto, inicio) => jwt.sign({ iat: inicio }, secreto, {
    expiresIn: 900, subject: normal.sub, jwtid: normal.jti,
    issuer: config.jwt.emisor, audience: config.jwt.audiencia, algorithm: "HS256",
  });
  await token(api.get(base + "/auth/me"), crear(randomBytes(32), normal.iat)).expect(401);
  await token(api.get(base + "/auth/me"), crear(config.jwt.secreto, iat)).expect(401);
  const sesion = (await iniciar(correoDemo("ana")).expect(200)).body.datos.accessToken;
  await pool.query(
    "UPDATE public.sesiones SET creada_en=now()-interval '2 minutes', expira_en=now()-interval '1 minute' WHERE id=$1",
    [jwt.decode(sesion).jti],
  );
  await token(api.get(base + "/auth/me"), sesion).expect(401);
});

test("los tres roles consultan su perfil y solo el administrador lista cuentas o roles", async () => {
  for (const [bearer, rol] of [[admin, "administrador"], [lider, "lider"], [colaborador, "colaborador"]]) {
    const r = await token(api.get(base + "/auth/me"), bearer).expect(200);
    assert.equal(r.body.datos.rol, rol);
    await token(api.get(base + "/usuarios"), bearer).expect(rol === "administrador" ? 200 : 403);
    await token(api.get(base + "/roles"), bearer).expect(rol === "administrador" ? 200 : 403);
  }
  const roles = await token(api.get(base + "/roles"), admin).expect(200);
  assert.equal(roles.body.datos.length, 3);
});

test("último administrador y dirección activa conservan sus invariantes", async () => {
  const id = jwt.decode(admin).sub;
  const r = await token(api.patch(base + "/usuarios/" + id + "/rol"), admin)
    .send({ rol: "colaborador" }).expect(409);
  assert.equal(r.body.codigo, "ULTIMO_ADMINISTRADOR");
  await token(api.delete(base + "/usuarios/" + id), admin).expect(409);
  const d = await token(api.patch(base + "/usuarios/" + jwt.decode(lider).sub + "/activacion"), admin)
    .send({ activo: false }).expect(409);
  assert.equal(d.body.codigo, "DIRECCION_PENDIENTE");
});

test("administradores concurrentes no pueden dejar cero cuentas activas", async () => {
  const temporal = cuentaPrueba("Administración temporal", "administrador");
  const nueva = await alta(temporal);
  const segundo = (await iniciar(temporal.correo, temporal.contrasena).expect(200)).body.datos.accessToken;
  const [uno, dos] = await Promise.all([
    token(api.patch(base + "/usuarios/" + nueva.id + "/activacion"), admin).send({ activo: false }),
    token(api.patch(base + "/usuarios/" + jwt.decode(admin).sub + "/activacion"), segundo).send({ activo: false }),
  ]);
  assert.deepEqual([uno.status, dos.status].sort(), [200, 401]);
  if (dos.status === 200) {
    await token(api.patch(base + "/usuarios/" + jwt.decode(admin).sub + "/activacion"), segundo)
      .send({ activo: true }).expect(200);
    admin = (await iniciar(correoDemo("admin")).expect(200)).body.datos.accessToken;
    await token(api.patch(base + "/usuarios/" + nueva.id + "/activacion"), admin)
      .send({ activo: false }).expect(200);
  }
});

test("creación, consulta, edición, correo único y protección de hashes", async () => {
  const datos = cuentaPrueba("  Cuenta nueva  ");
  const respuesta = await token(api.post(base + "/usuarios"), admin).send(datos).expect(201);
  const creada = respuesta.body.datos;
  assert.equal(creada.nombre, "Cuenta nueva");
  assert.equal(creada.activo, true);
  assert.equal(creada.rol, "colaborador");
  assert.ok(!respuesta.text.includes(datos.contrasena) && !respuesta.text.includes("hash"));
  assert.equal(respuesta.headers.location, base + "/usuarios/" + creada.id);
  await token(api.get(respuesta.headers.location), admin).expect(200);
  const editada = await token(api.patch(respuesta.headers.location), admin)
    .send({ nombre: "Editada", correo: datos.correo.toUpperCase() }).expect(200);
  assert.equal(editada.body.datos.nombre, "Editada");
  assert.equal(editada.body.datos.correo, datos.correo);
  const duplicada = await token(api.post(base + "/usuarios"), admin).send(datos).expect(409);
  assert.equal(duplicada.body.codigo, "CORREO_DUPLICADO");
  await token(api.get(base + "/usuarios/" + randomUUID()), admin).expect(404);
});

test("líder y colaborador no escalan con cuerpos ni cabeceras de solicitud", async () => {
  const propia = jwt.decode(colaborador).sub;
  for (const actor of [lider, colaborador]) {
    await token(api.post(base + "/usuarios"), actor).send(cuentaPrueba("No autorizada", "administrador")).expect(403);
    await token(api.patch(base + "/usuarios/" + propia + "/rol"), actor)
      .set("X-Role", "administrador").send({ rol: "administrador" }).expect(403);
  }
  await token(api.patch(base + "/usuarios/" + propia), admin).send({ nombre: "Mantener", rol: "administrador" }).expect(422);
  const r = await token(api.get(base + "/auth/me"), colaborador).expect(200);
  assert.equal(r.body.datos.rol, "colaborador");
});

test("asignar rol revoca sesiones y aplica el rol vigente al volver a entrar", async () => {
  const datos = cuentaPrueba();
  const nueva = await alta(datos);
  const antigua = (await iniciar(datos.correo, datos.contrasena).expect(200)).body.datos.accessToken;
  const r = await token(api.patch(base + "/usuarios/" + nueva.id + "/rol"), admin).send({ rol: "lider" }).expect(200);
  assert.equal(r.body.datos.rol, "lider");
  await token(api.get(base + "/auth/me"), antigua).expect(401);
  const reingreso = await iniciar(datos.correo, datos.contrasena).expect(200);
  assert.equal(reingreso.body.datos.usuario.rol, "lider");
});

test("baja lógica, desactivación y reactivación de cuentas revocan acceso", async () => {
  const datos = cuentaPrueba();
  const nueva = await alta(datos);
  const sesion = (await iniciar(datos.correo, datos.contrasena).expect(200)).body.datos.accessToken;
  await token(api.patch(base + "/usuarios/" + nueva.id + "/activacion"), admin).send({ activo: false }).expect(200);
  await token(api.get(base + "/auth/me"), sesion).expect(401);
  await iniciar(datos.correo, datos.contrasena).expect(401);
  await token(api.patch(base + "/usuarios/" + nueva.id + "/activacion"), admin).send({ activo: true }).expect(200);
  await iniciar(datos.correo, datos.contrasena).expect(200);
  await token(api.delete(base + "/usuarios/" + nueva.id), admin).expect(204);
  const r = await token(api.get(base + "/usuarios/" + nueva.id), admin).expect(200);
  assert.equal(r.body.datos.activo, false);
  await iniciar(datos.correo, datos.contrasena).expect(401);
});

test("logout revoca la sesión actual y conserva otra sesión del mismo usuario", async () => {
  const otra = (await iniciar(correoDemo("ana")).expect(200)).body.datos.accessToken;
  await token(api.post(base + "/auth/logout"), otra).expect(204);
  await token(api.get(base + "/auth/me"), otra).expect(401);
  await token(api.get(base + "/auth/me"), colaborador).expect(200);
});

test("cambio de contraseña, revalidación y reinicio administrativo de sesiones", async () => {
  const datos = cuentaPrueba();
  const nueva = await alta(datos);
  const primera = (await iniciar(datos.correo, datos.contrasena).expect(200)).body.datos.accessToken;
  const segunda = (await iniciar(datos.correo, datos.contrasena).expect(200)).body.datos.accessToken;
  const nuevaClave = claveAleatoria();
  await token(api.patch(base + "/auth/contrasena"), primera)
    .send({ contrasenaActual: claveAleatoria(), contrasenaNueva: nuevaClave }).expect(401);
  await token(api.patch(base + "/auth/contrasena"), primera)
    .send({ contrasenaActual: datos.contrasena, contrasenaNueva: datos.contrasena }).expect(422);
  await token(api.patch(base + "/auth/contrasena"), primera)
    .send({ contrasenaActual: datos.contrasena, contrasenaNueva: nuevaClave }).expect(204);
  await token(api.get(base + "/auth/me"), primera).expect(401);
  await token(api.get(base + "/auth/me"), segunda).expect(401);
  await iniciar(datos.correo, datos.contrasena).expect(401);
  const tercera = (await iniciar(datos.correo, nuevaClave).expect(200)).body.datos.accessToken;
  const final = claveAleatoria();
  await token(api.patch(base + "/usuarios/" + nueva.id), admin).send({ contrasena: final }).expect(200);
  await token(api.get(base + "/auth/me"), tercera).expect(401);
  await iniciar(datos.correo, final).expect(200);
});

test("validación diferencia 400, 413, 415 y 422, con errores sin valores de entrada", async () => {
  await api.post(base + "/auth/login").set("Content-Type", "application/json").send('{"correo":').expect(400);
  await api.post(base + "/auth/login").set("Content-Type", "text/plain").send("texto").expect(415);
  await api.post(base + "/auth/login").send({ correo: "a".repeat(17 * 1024) }).expect(413);
  const r = await token(api.post(base + "/usuarios"), admin).send({ nombre: "  ", correo: "dato sin correo", rol: "lider", contrasena: "x" }).expect(422);
  assert.ok(r.body.errores.some((error) => error.campo === "correo"));
  assert.ok(!r.text.includes("dato sin correo"));
  await token(api.patch(base + "/usuarios/" + randomUUID() + "/activacion"), admin).send({ activo: "false" }).expect(422);
  await token(api.get(base + "/usuarios/uuid-no-valido"), admin).expect(422);
  await token(api.get(base + "/usuarios?limite=2&limite=3"), admin).expect(422);
  await token(api.patch(base + "/usuarios/" + randomUUID()), admin).send({}).expect(422);
});

test("paginación, filtros y búsqueda parametrizada de literales con apóstrofo y porcentaje", async () => {
  const nombre = "Revisión O'Brien al 100%";
  const creada = await alta(cuentaPrueba(nombre));
  const lista = (pagina) => token(api.get(base + "/usuarios"), admin)
    .query({ rol: "colaborador", activo: "true", orden: "nombre", direccion: "asc", limite: 2, pagina }).expect(200);
  const una = (await lista(1)).body;
  const dos = (await lista(2)).body;
  assert.ok(una.paginacion.total >= 3);
  assert.equal(una.datos.length, 2);
  assert.equal(dos.paginacion.pagina, 2);
  assert.equal(new Set([...una.datos, ...dos.datos].map((u) => u.id)).size, 4);
  assert.deepEqual((await lista(9999)).body.datos, []);
  const literal = await token(api.get(base + "/usuarios"), admin).query({ buscar: "o'brien AL 100%" }).expect(200);
  assert.deepEqual(literal.body.datos.map((u) => u.id), [creada.id]);
  await token(api.get(base + "/usuarios"), admin).query({ orden: "campo_no_permitido" }).expect(422);
});

test("pertenencia de proyecto y de equipo provienen de la base", async () => {
  const auth = await crearAutenticacion(pool, config.jwt);
  const alcance = express();
  alcance.use((req, _res, next) => { req.solicitudId = randomUUID(); next(); });
  alcance.get("/p/:proyectoId", requerirSesion(auth), autorizarProyecto(pool), (_req, res) => res.status(204).end());
  alcance.get("/p/:proyectoId/e/:equipoId", requerirSesion(auth), autorizarEquipo(pool), (_req, res) => res.status(204).end());
  alcance.patch("/p/:proyectoId", requerirSesion(auth), autorizarProyecto(pool, { dirigir: true, escribir: true }), (_req, res) => res.status(204).end());
  alcance.use(manejarErrores(() => {}));
  const cliente = request(alcance);
  const p = (n) => "/p/20000000-0000-4000-8000-00000000000" + n;
  const e = (n) => "/e/30000000-0000-4000-8000-00000000000" + n;
  await token(cliente.get(p(1) + e(1)), colaborador).expect(204);
  await token(cliente.get(p(1) + e(2)), colaborador).expect(404);
  await token(cliente.get(p(2)), colaborador).expect(404);
  await token(cliente.patch(p(1)), colaborador).expect(403);
  await token(cliente.patch(p(1)), lider).expect(204);
  await token(cliente.patch(p(4)), admin).expect(409);
});

test("rate limiting del login aplica 429 a intentos repetidos", async () => {
  const limitado = request(await crearApp({ pool, config: { ...config, limiteLoginIp: 3, limiteLoginCuenta: 2 } }));
  const alias = correoDemo(randomUUID());
  await iniciar(alias, claveAleatoria(), limitado).expect(401);
  await iniciar(alias, claveAleatoria(), limitado).expect(401);
  const r = await iniciar(alias, claveAleatoria(), limitado).expect(429);
  assert.ok(r.headers["retry-after"]);
  assert.equal(r.body.codigo, "LIMITE_SOLICITUDES");
  await iniciar(correoDemo(randomUUID()), claveAleatoria(), limitado).expect(429);
});

test("errores 404, 500 y 503 omiten detalles internos y correlacionan solicitudes", async () => {
  await api.get(base + "/inexistente").expect(404);
  const marcador = "detalle interno sensible de prueba";
  const registrar = (dato) => logs.push(dato);
  const simulada = request(await crearApp({
    pool: { query: () => Promise.reject(new Error(marcador)) }, config, registrar,
  }));
  const r = await token(simulada.get(base + "/auth/me"), admin).expect(500);
  assert.ok(!r.text.includes(marcador) && !r.text.includes("stack"));
  assert.equal(r.body.solicitudId, r.headers["x-request-id"]);
  assert.equal(logs.at(-1).solicitudId, r.body.solicitudId);
  assert.ok(!JSON.stringify(logs).includes(marcador));
  await simulada.get(base + "/salud").expect(503);
});

test("bitácora contiene inicios y cambios de cuenta sin credenciales", async () => {
  const { rows } = await pool.query(
    "SELECT actor_id, entidad, entidad_id, accion, resultado, cambios, ocurrido_en FROM public.bitacora_actividades",
  );
  const acciones = new Set(rows.map((r) => r.accion + "/" + r.resultado));
  for (const accion of ["iniciar_sesion/exito", "iniciar_sesion/rechazo", "cerrar_sesion/exito", "cambiar_contrasena/exito",
      "crear_usuario/exito", "editar_usuario/exito", "cambiar_rol/exito", "desactivar_usuario/exito", "eliminar_usuario/exito"]) {
    assert.ok(acciones.has(accion), accion);
  }
  assert.ok(rows.some((r) => r.accion === "crear_usuario" && r.actor_id && r.entidad_id && r.ocurrido_en));
  assert.ok(!JSON.stringify(rows).includes(claveDemo()) && !JSON.stringify(rows).includes(admin));
  assert.ok(rows.every((r) => !Object.keys(r.cambios).some((k) => /token|hash|contrasena/i.test(k))));
});

test("aprovisionamiento crea el primer administrador, valida datos y rechaza duplicarlo", async () => {
  await assert.rejects(validarAdministradorInicial({ nombre: "", correo: "inválido", contrasena: "corta" }), { estado: 422 });
  const datos = await validarAdministradorInicial(cuentaPrueba("Validación inicial"));
  await assert.rejects(provisionarPrimerAdmin(pool, datos), { codigo: "ADMIN_YA_EXISTE" });
  const { rows: originales } = await pool.query(
    "UPDATE public.usuarios SET rol_codigo = 'colaborador' WHERE rol_codigo = 'administrador' RETURNING id",
  );
  let creada;
  try {
    creada = await provisionarPrimerAdmin(pool, datos);
    const sesion = await iniciar(datos.correo, datos.contrasena).expect(200);
    assert.equal(sesion.body.datos.usuario.rol, "administrador");
    await assert.rejects(provisionarPrimerAdmin(pool, datos), { codigo: "ADMIN_YA_EXISTE" });
  } finally {
    await enTransaccion(pool, async (db) => {
      await db.query("UPDATE public.usuarios SET rol_codigo = 'administrador' WHERE id = ANY($1::uuid[])",
        [originales.map((usuario) => usuario.id)]);
      if (creada) {
        await db.query("UPDATE public.usuarios SET desactivado_en = now() WHERE id = $1", [creada.id]);
      }
    });
  }
});
