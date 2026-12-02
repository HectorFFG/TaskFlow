import { createHash } from "node:crypto";
import { enTransaccion } from "../config/postgres.js";
import { estadosReporte, reportes, valorReporte } from "../config/reportes.js";
import { comprobarAmbito } from "../middlewares/autorizacion.js";
import { obtenerDashboard, obtenerReporte, responsablesYEquipos } from "../models/estadisticas.js";
import { accesoDenegado, ErrorHttp, recursoAusente } from "../utils/http.js";
import { registrarActividad } from "./bitacora.js";

async function comprobarFiltros(db, actor, filtros, reporte) {
  const { proyectoId, equipoId, responsableId } = filtros;
  if (proyectoId) await comprobarAmbito(db, { usuarioId: actor.id, proyectoId, equipoId, dirigir: reporte });
  else if (reporte && actor.usuario.rol !== "administrador") throw accesoDenegado();
  if (responsableId) {
    const opciones = await responsablesYEquipos(db, actor.id, filtros);
    if (!opciones.responsables.some(({ id }) => id === responsableId)) throw recursoAusente();
  }
}

export async function dashboard(pool, actor, filtros) {
  return enTransaccion(pool, async (db) => {
    await comprobarFiltros(db, actor, filtros, false);
    return obtenerDashboard(db, actor.id, filtros);
  }, { lecturaConsistente: true });
}

export async function conjuntoReporte(pool, actor, filtros, tipo) {
  const datos = await enTransaccion(pool, async (db) => {
    await comprobarFiltros(db, actor, filtros, true);
    return obtenerReporte(db, actor.id, filtros, tipo);
  }, { lecturaConsistente: true });
  if (datos.filas.length > 5000) {
    throw new ErrorHttp(422, "LIMITE_REPORTE", "Acota los filtros para obtener un máximo de 5,000 filas.");
  }
  const { titulo, columnas } = reportes[tipo];
  const filas = datos.filas.map((fila) => Object.fromEntries(columnas.map((col) => [col.clave, valorReporte(col, fila)])));
  const aplicados = {
    proyecto: datos.proyecto ?? "Todos los autorizados",
    equipo: datos.equipo ?? "Todos",
    responsable: datos.responsable ?? "Todos",
    estado: estadosReporte[filtros.estado] ?? "Todos",
    desde: filtros.desde ?? null,
    hasta: filtros.hasta ?? null,
  };
  const huella = createHash("sha256").update(JSON.stringify({ tipo, aplicados, resumen: datos.resumen, filas })).digest("hex");
  return { titulo, columnas, filas, resumen: datos.resumen, filtros: aplicados, huella, generadoEn: new Date().toISOString() };
}

export function comprobarHuella(esperada, actual) {
  if (esperada && esperada !== actual) {
    throw new ErrorHttp(409, "REPORTE_ACTUALIZADO", "Los datos cambiaron desde la vista previa. Actualízala y vuelve a descargar.");
  }
}

export function auditarDescarga(db, actor, filtros, tipo, formato, filas) {
  return registrarActividad(db, {
    actorId: actor.id, proyectoId: filtros.proyectoId, entidad: "reporte", accion: "exportar_reporte",
    cambios: { tipo, formato, filas, equipoId: filtros.equipoId ?? null, responsableId: filtros.responsableId ?? null,
      estado: filtros.estado ?? null, desde: filtros.desde ?? null, hasta: filtros.hasta ?? null },
  });
}
