import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { enTransaccion } from "../config/postgres.js";
import * as sesiones from "../models/sesiones.js";
import * as usuarios from "../models/usuarios.js";
import { credencialesInvalidas, ErrorHttp, sesionInvalida } from "../utils/http.js";
import { uuid } from "../validators/usuarios.js";
import { bloquearActor, costoBcrypt } from "./cuentas.js";
import { registrarActividad } from "./bitacora.js";

const ttlSegundos = 900;

export async function crearAutenticacion(pool, { secreto, emisor, audiencia }) {
  const hashAlternativo = await bcrypt.hash(randomBytes(24).toString("hex"), costoBcrypt);

  async function registrarSesion(db, usuarioId, accion, resultado = "exito") {
    await registrarActividad(db, {
      actorId: usuarioId, entidad: "usuario", entidadId: usuarioId, accion, resultado,
    });
  }

  async function iniciar({ correo, contrasena }) {
    const encontrado = await usuarios.buscarCredenciales(pool, correo);
    const coincide = await bcrypt.compare(contrasena, encontrado?.activo ? encontrado.contrasena_hash : hashAlternativo);
    if (!encontrado?.activo || !coincide) {
      await registrarSesion(pool, encontrado?.id ?? null, "iniciar_sesion", "rechazo");
      throw credencialesInvalidas();
    }

    const resultado = await enTransaccion(pool, async (db) => {
      const cuenta = await usuarios.bloquearUsuario(db, encontrado.id);
      if (!cuenta?.activo || cuenta.correo !== correo || cuenta.contrasena_hash !== encontrado.contrasena_hash) {
        await registrarSesion(db, cuenta?.id ?? null, "iniciar_sesion", "rechazo");
        return null;
      }

      const sesionId = randomUUID();
      const iat = Math.floor(Date.now() / 1000);
      await sesiones.crearSesion(db, sesionId, cuenta.id, new Date((iat + ttlSegundos) * 1000));
      const accessToken = jwt.sign({ iat }, secreto, {
        algorithm: "HS256", issuer: emisor, audience: audiencia, subject: cuenta.id,
        jwtid: sesionId, expiresIn: ttlSegundos,
      });
      await registrarSesion(db, cuenta.id, "iniciar_sesion");
      const { id, nombre, correo: correoCuenta, rol } = cuenta;
      return { accessToken, tipoToken: "Bearer", expiraEnSegundos: ttlSegundos, usuario: { id, nombre, correo: correoCuenta, rol } };
    });

    if (!resultado) throw credencialesInvalidas();
    return resultado;
  }

  async function autenticar(authorization) {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(authorization ?? "")?.[1];
    if (!token) throw sesionInvalida();

    let datos;
    try {
      datos = jwt.verify(token, secreto, { algorithms: ["HS256"], issuer: emisor, audience: audiencia });
    } catch {
      throw sesionInvalida();
    }
    if (!uuid.test(datos.sub ?? "") || !uuid.test(datos.jti ?? "") ||
        !Number.isInteger(datos.exp) || !Number.isInteger(datos.iat) ||
        datos.exp - datos.iat !== ttlSegundos) {
      throw sesionInvalida();
    }

    const cuenta = await sesiones.buscarSesion(pool, datos.jti, datos.sub);
    if (!cuenta) throw sesionInvalida();
    return { usuario: cuenta, sesionId: datos.jti, id: cuenta.id };
  }

  async function cerrar(actor) {
    await enTransaccion(pool, async (db) => {
      await bloquearActor(db, actor);
      await sesiones.revocarSesion(db, actor.sesionId, actor.id);
      await registrarSesion(db, actor.id, "cerrar_sesion");
    });
  }

  async function cambiarClave(actor, { contrasenaActual, contrasenaNueva }) {
    const encontrado = await usuarios.buscarClave(pool, actor.id);
    if (!encontrado || !(await bcrypt.compare(contrasenaActual, encontrado.contrasena_hash))) {
      throw credencialesInvalidas();
    }
    if (contrasenaNueva === contrasenaActual) {
      throw new ErrorHttp(422, "CONTRASENA_SIN_CAMBIOS", "Elige una contraseña distinta de la actual.");
    }
    const hash = await bcrypt.hash(contrasenaNueva, costoBcrypt);
    await enTransaccion(pool, async (db) => {
      const cuenta = await bloquearActor(db, actor);
      if (cuenta.contrasena_hash !== encontrado.contrasena_hash) throw credencialesInvalidas();
      await usuarios.editarUsuario(db, actor.id, { hash });
      await sesiones.revocarSesiones(db, actor.id);
      await registrarSesion(db, actor.id, "cambiar_contrasena");
    });
  }

  return { iniciar, autenticar, cerrar, cambiarClave };
}
