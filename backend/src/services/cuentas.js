import bcrypt from "bcrypt";
import { enTransaccion } from "../config/postgres.js";
import { bloquearSesion, revocarSesiones } from "../models/sesiones.js";
import * as usuarios from "../models/usuarios.js";
import { accesoDenegado, ErrorHttp, recursoAusente, sesionInvalida } from "../utils/http.js";
import { registrarActividad } from "./bitacora.js";

export { listarRoles, listarUsuarios } from "../models/usuarios.js";

export const costoBcrypt = 12;

const conflictos = new Map([
  ["usuarios_correo_key", ["CORREO_DUPLICADO", "El correo ya está registrado."]],
  ["usuario_dirige_proyecto", ["DIRECCION_PENDIENTE", "Transfiere la dirección del proyecto antes del cambio."]],
  ["usuario_tareas_activas", ["ASIGNACIONES_PENDIENTES", "Reasigna las tareas activas antes de desactivar la cuenta."]],
]);

export async function bloquearActor(db, actor) {
  const cuenta = await usuarios.bloquearUsuario(db, actor.id);
  if (!cuenta?.activo || !(await bloquearSesion(db, actor.sesionId, actor.id))) throw sesionInvalida();
  return cuenta;
}

async function administrar(pool, actor, operacion) {
  try {
    return await enTransaccion(pool, async (db) => {
      // Serializa alta, cambio de rol y desactivación entre administradores.
      await db.query("SELECT pg_advisory_xact_lock(20261130, 31)");
      const cuenta = await bloquearActor(db, actor);
      if (cuenta.rol !== "administrador") throw accesoDenegado();
      return operacion(db);
    });
  } catch (error) {
    const conflicto = conflictos.get(error.constraint);
    if (conflicto) throw new ErrorHttp(409, ...conflicto);
    throw error;
  }
}

async function actividad(db, actor, id, accion, cambios) {
  return registrarActividad(db, { actorId: actor.id, entidad: "usuario", entidadId: id, accion, cambios });
}

async function destino(db, id) {
  const usuario = await usuarios.bloquearUsuario(db, id);
  if (!usuario) throw recursoAusente();
  return usuario;
}

export async function consultarUsuario(db, id) {
  const usuario = await usuarios.obtenerUsuario(db, id);
  if (!usuario) throw recursoAusente();
  return usuario;
}

async function protegerUltimo(db, objetivo) {
  if (objetivo.activo && objetivo.rol === "administrador" && !(await usuarios.otroAdministradorActivo(db, objetivo.id))) {
    throw new ErrorHttp(409, "ULTIMO_ADMINISTRADOR", "Debe permanecer al menos una cuenta administradora activa.");
  }
}

export async function altaUsuario(pool, actor, datos) {
  const hash = await bcrypt.hash(datos.contrasena, costoBcrypt);
  return administrar(pool, actor, async (db) => {
    const nuevo = await usuarios.crearUsuario(db, { ...datos, hash });
    await actividad(db, actor, nuevo.id, "crear_usuario", { rol: nuevo.rol });
    return nuevo;
  });
}

export async function editarUsuario(pool, actor, id, datos) {
  const hash = datos.contrasena ? await bcrypt.hash(datos.contrasena, costoBcrypt) : undefined;
  return administrar(pool, actor, async (db) => {
    await destino(db, id);
    const usuario = await usuarios.editarUsuario(db, id, { ...datos, hash });
    if (hash) await revocarSesiones(db, id);
    await actividad(db, actor, id, "editar_usuario", {
      campos: Object.keys(datos).filter((campo) => campo !== "contrasena"),
      credencialRenovada: Boolean(hash),
    });
    return usuario;
  });
}

export async function cambiarRol(pool, actor, id, rol) {
  return administrar(pool, actor, async (db) => {
    const anterior = await destino(db, id);
    if (anterior.rol === rol) return usuarios.obtenerUsuario(db, id);
    await protegerUltimo(db, anterior);
    const usuario = await usuarios.cambiarRol(db, id, rol);
    await revocarSesiones(db, id);
    await actividad(db, actor, id, "cambiar_rol", { anterior: anterior.rol, nuevo: rol });
    return usuario;
  });
}

export async function cambiarActivacion(pool, actor, id, activo, accion) {
  return administrar(pool, actor, async (db) => {
    const anterior = await destino(db, id);
    if (anterior.activo === activo) return usuarios.obtenerUsuario(db, id);
    if (!activo) await protegerUltimo(db, anterior);
    const usuario = await usuarios.establecerActivacion(db, id, activo);
    if (!activo) await revocarSesiones(db, id);
    await actividad(db, actor, id, accion, { activo });
    return usuario;
  });
}

export async function provisionarPrimerAdmin(pool, { nombre, correo, contrasena }) {
  const hash = await bcrypt.hash(contrasena, costoBcrypt);
  return enTransaccion(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(20261130, 31)");
    if (await usuarios.existeAdministrador(db)) {
      throw new ErrorHttp(409, "ADMIN_YA_EXISTE", "Ya existe una cuenta administradora.");
    }
    const usuario = await usuarios.crearUsuario(db, { nombre, correo, rol: "administrador", hash });
    await registrarActividad(db, {
      entidad: "usuario", entidadId: usuario.id, accion: "provisionar_administrador",
    });
    return usuario;
  });
}
