import * as proyectos from "../models/proyectos.js";
import { enTransaccion } from "../config/postgres.js";
import { cuentaActiva, integrarProyecto } from "../models/equipos.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { registrarActividad } from "./bitacora.js";
import { bloquearActor } from "./cuentas.js";
import { comprobarVersion, mutarProyecto, transaccionDominio } from "./alcance.js";

export function listarProyectos(pool, actorId, entrada) {
  if (!entrada.resumen) return proyectos.listarProyectos(pool, actorId, entrada);
  return enTransaccion(pool, async (db) => {
    const pagina = await proyectos.listarProyectos(db, actorId, entrada);
    if (pagina.datos.length === 0) return pagina;
    const resumen = await proyectos.resumenProyectos(db, pagina.datos.map((p) => p.id));
    return { ...pagina, datos: pagina.datos.map((p) => ({ ...p, ...resumen.get(p.id) })) };
  }, { lecturaConsistente: true });
}

export async function eventoProyecto(db, actor, proyectoId, entidad, entidadId, accion, cambios = {}) {
  await registrarActividad(db, { actorId: actor.id, proyectoId, entidad, entidadId, accion, cambios });
}

export async function detalleProyecto(db, proyectoId) {
  const proyecto = await proyectos.obtenerProyecto(db, proyectoId);
  if (!proyecto) throw recursoAusente();
  return proyecto;
}

export async function avanceProyecto(db, proyectoId) {
  const avance = await proyectos.obtenerAvance(db, proyectoId);
  if (!avance) throw recursoAusente();
  return avance;
}

async function validarLider(db, id) {
  if ((await cuentaActiva(db, id))?.rol !== "lider") {
    throw new ErrorHttp(409, "LIDER_INVALIDO", "Selecciona una cuenta activa con rol Líder.");
  }
}

export function altaProyecto(pool, actor, entrada) {
  return transaccionDominio(pool, async (db) => {
    if ((await bloquearActor(db, actor)).rol !== "administrador") throw accesoDenegado();
    await validarLider(db, entrada.liderId);
    const proyecto = await proyectos.crearProyecto(db, entrada);
    await integrarProyecto(db, proyecto.id, entrada.liderId);
    await eventoProyecto(db, actor, proyecto.id, "proyecto", proyecto.id, "crear_proyecto", {
      liderId: proyecto.liderId, fechaInicio: proyecto.fechaInicio, fechaFin: proyecto.fechaFin,
    });
    return proyecto;
  });
}

export function cambiarProyecto(pool, actor, id, operacion, { version, ...cambios }) {
  const administracion = operacion === "direccion" || operacion === "eliminar";
  const escribir = operacion === "editar" || operacion === "direccion";
  return mutarProyecto(pool, actor, id, { dirigir: true, escribir, admin: administracion }, async (db, anterior) => {
    comprobarVersion(anterior, version);
    let actual;
    let accion;
    let auditoria;
    switch (operacion) {
      case "editar": {
        const campos = Object.keys(cambios).filter((campo) => cambios[campo] !== anterior[campo]);
        if (!campos.length) return anterior;
        actual = await proyectos.editarProyecto(db, id, { ...anterior, ...cambios });
        accion = "editar_proyecto";
        auditoria = { campos, fechaInicio: actual.fechaInicio, fechaFin: actual.fechaFin };
        break;
      }
      case "direccion":
        if (anterior.liderId === cambios.liderId) return anterior;
        await validarLider(db, cambios.liderId);
        await integrarProyecto(db, id, cambios.liderId);
        actual = await proyectos.transferirDireccion(db, id, cambios.liderId);
        accion = "transferir_direccion";
        auditoria = { anterior: anterior.liderId, nuevo: cambios.liderId };
        break;
      case "archivo":
        if (Boolean(anterior.archivadoEn) === cambios.archivado) return anterior;
        actual = await proyectos.archivarProyecto(db, id, cambios.archivado);
        accion = cambios.archivado ? "archivar_proyecto" : "restaurar_proyecto";
        auditoria = { archivado: cambios.archivado };
        break;
      case "eliminar":
        if (!anterior.archivadoEn) {
          throw new ErrorHttp(409, "ARCHIVO_REQUERIDO", "Archiva el proyecto antes de eliminarlo.");
        }
        await proyectos.eliminarProyecto(db, id);
        accion = "eliminar_proyecto";
        break;
    }
    await eventoProyecto(db, actor, id, "proyecto", id, accion, auditoria);
    return actual;
  });
}
