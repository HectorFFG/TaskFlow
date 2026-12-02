import { paginar } from "./paginacion.js";

const fechaLocal = " AT TIME ZONE 'America/Tegucigalpa'";
function intervalo(desde, hasta) {
  return " AND (" + desde + "::date IS NULL OR ocurrido_en >= (" + desde + "::date::timestamp" + fechaLocal + ")) " +
    "AND (" + hasta + "::date IS NULL OR ocurrido_en < ((" + hasta + "::date + 1)::timestamp" + fechaLocal + "))";
}

export async function registrarHistorial(db, tareaId, actorId, accion, cambios, anterior = null, nuevo = null) {
  await db.query(
    "INSERT INTO public.historial_tareas (tarea_id,actor_id,accion,cambios,estado_anterior,estado_nuevo) VALUES ($1,$2,$3,$4,$5,$6)",
    [tareaId, actorId, accion, cambios, anterior, nuevo],
  );
}

export function historial(db, tareaId, entrada) {
  const { accion = null, desde = null, hasta = null } = entrada;
  return paginar(db,
    'SELECT id, tarea_id AS "tareaId", actor_id AS "actorId", accion, estado_anterior AS "estadoAnterior", ' +
    'estado_nuevo AS "estadoNuevo", cambios, ocurrido_en AS "ocurridoEn" FROM public.historial_tareas ' +
    "WHERE tarea_id=$1 AND ($2::text IS NULL OR accion=$2)" + intervalo("$3", "$4"),
    [tareaId, accion, desde, hasta], entrada, '"ocurridoEn" DESC, id DESC',
  );
}

export function bitacora(db, proyectoId, entrada, { propio = null } = {}) {
  const { actorId = null, accion = null, entidad = null, desde = null, hasta = null } = entrada;
  return paginar(db,
    'SELECT id, actor_id AS "actorId", proyecto_id AS "proyectoId", entidad, entidad_id AS "entidadId",' +
    'accion, resultado, cambios, ocurrido_en AS "ocurridoEn" FROM public.bitacora_actividades b ' +
    "WHERE ($1::uuid IS NULL OR b.proyecto_id=$1) AND ($2::uuid IS NULL OR b.actor_id=$2) " +
    "AND ($3::text IS NULL OR b.accion=$3)" + intervalo("$4", "$5") + "AND ($6::text IS NULL OR b.entidad=$6) " +
    "AND ($7::uuid IS NULL OR (b.actor_id=$7 AND (b.proyecto_id IS NULL OR EXISTS (" +
    "SELECT 1 FROM public.proyectos p JOIN public.usuarios u ON u.id=$7 AND u.desactivado_en IS NULL " +
    "WHERE p.id=b.proyecto_id AND p.eliminado_en IS NULL AND (u.rol_codigo='administrador' OR EXISTS (" +
    "SELECT 1 FROM public.integrantes i WHERE i.proyecto_id=p.id AND i.usuario_id=$7 AND i.retirado_en IS NULL))))))",
    [proyectoId, actorId, accion, desde, hasta, entidad, propio], entrada, '"ocurridoEn" DESC, id DESC',
  );
}
