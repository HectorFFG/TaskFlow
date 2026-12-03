import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { crearPool, enTransaccion } from "../../backend/src/config/postgres.js";

const bcrypt = createRequire(new URL("../../backend/package.json", import.meta.url))("bcrypt");
const pool = crearPool();
const proyecto = (n) => '20000000-0000-4000-8000-' + String(n).padStart(12, "0");
const usuario = (n) => '10000000-0000-4000-8000-' + String(n).padStart(12, "0");
const tarea = (n) => '50000000-0000-4000-8000-' + String(n).padStart(12, "0");
const equipo = '30000000-0000-4000-8000-000000000001';
const revertir = new Error("Revertir cambios temporales de prueba");

before(async () => {
  assert.equal(process.env.PGHOST, "127.0.0.1");
  assert.notEqual(process.env.PGPORT, "5432");
  const { rows: [info] } = await pool.query(
    "SELECT current_setting('taskflow.entorno', true) AS entorno",
  );
  assert.equal(info.entorno, "aislado", "Las pruebas requieren el servidor PostgreSQL temporal.");
});

after(async () => pool.end());

test("conexión Pool, rol limitado y migración reproducida dos veces", async () => {
  const { rows: [info] } = await pool.query(
    "SELECT current_database() AS base, current_user AS usuario, " +
    "NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS limitado " +
    "FROM pg_catalog.pg_roles WHERE rolname = current_user",
  );
  assert.deepEqual(info, { base: "proyecto6_dev", usuario: "proyecto6_app", limitado: true });
  const { rows } = await pool.query("SELECT version FROM public.taskflow_migraciones ORDER BY version");
  assert.deepEqual(rows.map((row) => row.version), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const { rows: [tablas] } = await pool.query(
    "SELECT count(*)::int AS total FROM pg_catalog.pg_tables WHERE schemaname = 'public'",
  );
  assert.equal(tablas.total, 18);
});

test("las dependencias no pueden tener el mismo extremo o cruzar proyectos", async () => {
  const sql = "INSERT INTO public.dependencias_tareas (proyecto_id,dependiente_id,predecesora_id,creada_por_id) VALUES ($1,$2,$3,$4)";
  await assert.rejects(pool.query(sql, [proyecto(1), tarea(2), tarea(2), usuario(1)]), { code: "23514" });
  await assert.rejects(pool.query(sql, [proyecto(1), tarea(2), tarea(25), usuario(1)]), { code: "23503" });
});

test("los metadatos de archivos requieren tarea, autor, MIME autorizado y tamaño positivo", async () => {
  const sql = `INSERT INTO public.archivos_adjuntos (tarea_id,autor_id,nombre,clave,mime,bytes,sha256)
    VALUES ($1,$2,'prueba.pdf',gen_random_uuid(),$3,$4,repeat('0',64))`;
  await assert.rejects(pool.query(sql, [tarea(2), usuario(1), "application/pdf", 0]), { code: "23514" });
  await assert.rejects(pool.query(sql, [tarea(2), usuario(1), "text/plain", 100]), { code: "23514" });
  await assert.rejects(pool.query(sql, ["00000000-0000-4000-8000-000000000001", usuario(1), "application/pdf", 100]), { code: "23503" });
});

test("subtareas preservan sus referencias, posiciones y datos de finalización", async () => {
  const insertar = async (campos, codigo) => {
    await assert.rejects(pool.query(`INSERT INTO public.subtareas
      (tarea_id,titulo,posicion,creada_por_id,completada_por_id,completada_en,eliminado_en)
      VALUES ($1,'Elemento de prueba',$2,$3,$4,$5,$6)`, campos), { code: codigo });
  };
  const idInexistente = "00000000-0000-4000-8000-000000000001";
  await insertar([idInexistente, 1, usuario(1), null, null, null], "23503");
  await insertar([tarea(2), 0, usuario(1), null, null, null], "23514");
  await insertar([tarea(2), null, usuario(1), null, null, null], "23514");
  await insertar([tarea(2), 1, usuario(1), usuario(4), null, null], "23514");
  await insertar([tarea(2), 1, usuario(1), null, new Date(), null], "23514");
});

test("el catálogo y las filas conservan sus referencias e índices de tareas", async () => {
  const { rows: [integridad] } = await pool.query(`
    SELECT
      NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE connamespace='public'::regnamespace
        AND contype='f' AND NOT convalidated) AS referencias_validadas,
      NOT EXISTS (SELECT 1 FROM public.tareas t LEFT JOIN public.proyectos p ON p.id=t.proyecto_id
        LEFT JOIN public.integrantes i ON i.proyecto_id=t.proyecto_id AND i.usuario_id=t.responsable_id
        WHERE p.id IS NULL OR (t.responsable_id IS NOT NULL AND i.usuario_id IS NULL)) AS tareas_vinculadas,
      NOT EXISTS (SELECT 1 FROM public.comentarios c LEFT JOIN public.tareas t ON t.id=c.tarea_id
        LEFT JOIN public.usuarios u ON u.id=c.autor_id WHERE t.id IS NULL OR u.id IS NULL) AS comentarios_vinculados,
      NOT EXISTS (SELECT 1 FROM public.equipo_integrantes r LEFT JOIN public.equipos e
        ON e.id=r.equipo_id AND e.proyecto_id=r.proyecto_id LEFT JOIN public.integrantes i
        ON i.usuario_id=r.usuario_id AND i.proyecto_id=r.proyecto_id
        WHERE e.id IS NULL OR i.usuario_id IS NULL) AS equipos_vinculados,
      (SELECT count(*)::int=2 FROM pg_indexes WHERE schemaname='public'
        AND indexname IN ('tareas_tablero_activo_idx','tareas_responsable_idx')) AS indices_tareas
  `);
  assert.deepEqual(integridad, { referencias_validadas: true, tareas_vinculadas: true,
    comentarios_vinculados: true, equipos_vinculados: true, indices_tareas: true });
});

test("carga de roles, proyectos, equipos, tareas, eventos y bcrypt verificable", async () => {
  const { rows: [datos] } = await pool.query(
    "SELECT (SELECT count(*)::int FROM public.roles) AS roles, " +
    "(SELECT count(*)::int FROM public.usuarios) AS usuarios, " +
    "(SELECT count(*)::int FROM public.proyectos) AS proyectos, " +
    "(SELECT count(*)::int FROM public.equipos) AS equipos, " +
    "(SELECT count(*)::int FROM public.tareas) AS tareas, " +
    "(SELECT count(*)::int FROM public.comentarios) AS comentarios, " +
    "(SELECT count(*)::int FROM public.historial_tareas) AS historial, " +
    "(SELECT count(*)::int FROM public.bitacora_actividades) AS bitacora",
  );
  assert.deepEqual(datos, {
    roles: 3, usuarios: 8, proyectos: 4, equipos: 4, tareas: 42,
    comentarios: 12, historial: 72, bitacora: 5,
  });
  const { rows: hashes } = await pool.query("SELECT DISTINCT contrasena_hash FROM public.usuarios");
  assert.equal(hashes.length, 1);
  assert.equal(await bcrypt.compare(process.env.TASKFLOW_DEMO_PASSWORD, hashes[0].contrasena_hash), true);
  assert.equal(await bcrypt.compare("clave incorrecta de prueba", hashes[0].contrasena_hash), false);
});

test("la semilla rechaza una base con cuentas y conserva las filas", async () => {
  const catalogo = () => pool.query(
    "SELECT (SELECT count(*)::int FROM public.usuarios) AS usuarios, " +
    "(SELECT count(*)::int FROM public.proyectos) AS proyectos",
  );
  const { rows: antes } = await catalogo();
  const { rows: [cuenta] } = await pool.query(
    "SELECT contrasena_hash FROM public.usuarios WHERE id = $1", [usuario(1)],
  );
  const bin = process.env.TASKFLOW_PG_BIN || join(process.env.ProgramFiles, "PostgreSQL", "18", "bin");
  const semilla = fileURLToPath(new URL("../semillas/002_demostracion.sql", import.meta.url));
  await assert.rejects(promisify(execFile)(join(bin, "psql.exe"), ["-X", "-w", "-f", semilla], {
    env: { ...process.env, TASKFLOW_DEMO_HASH: cuenta.contrasena_hash },
    windowsHide: true,
  }), { stderr: /La carga demostrativa requiere una base migrada sin cuentas/ });
  assert.deepEqual((await catalogo()).rows, antes);
});

test("rechaza NOT NULL, correo duplicado y contraseña sin hash", async () => {
  await assert.rejects(pool.query("INSERT INTO public.tareas (proyecto_id, titulo) VALUES ($1, NULL)", [proyecto(1)]), { code: "23502" });
  await assert.rejects(pool.query(
    "INSERT INTO public.usuarios (rol_codigo, nombre, correo, contrasena_hash) " +
    "SELECT rol_codigo, nombre, correo, contrasena_hash FROM public.usuarios WHERE id = $1",
    [usuario(4)],
  ), { code: "23505" });
  await assert.rejects(pool.query(
    "INSERT INTO public.usuarios (rol_codigo, nombre, correo, contrasena_hash) VALUES ('colaborador', 'Prueba', 'hash@demo.taskflow.test', $1)",
    ["valor-sin-hash"],
  ), { code: "23514" });
});

test("rechaza claves foráneas huérfanas y estados desconocidos", async () => {
  await assert.rejects(pool.query(
    "INSERT INTO public.comentarios (tarea_id, autor_id, texto) VALUES ($1, $2, 'Prueba')",
    [tarea(999), usuario(4)],
  ), { code: "23503" });
  await assert.rejects(pool.query(
    "INSERT INTO public.tareas (proyecto_id, titulo, estado_codigo) VALUES ($1, 'Prueba', 'inexistente')",
    [proyecto(1)],
  ), { code: "23503" });
});

test("rechaza responsable y miembro de equipo de otro proyecto", async () => {
  await assert.rejects(pool.query(
    "INSERT INTO public.tareas (proyecto_id, responsable_id, titulo) VALUES ($1, $2, 'Prueba')",
    [proyecto(2), usuario(4)],
  ), { code: "23503", constraint: "tarea_responsable_integrante" });
  await assert.rejects(pool.query(
    "INSERT INTO public.equipo_integrantes (proyecto_id, equipo_id, usuario_id) VALUES ($1, $2, $3)",
    [proyecto(2), equipo, usuario(4)],
  ), { code: "23503", constraint: "equipo_integrante_proyecto" });
});

test("impide dirección inactiva, retiro con tareas y alta en membresía retirada", async () => {
  await assert.rejects(pool.query("UPDATE public.proyectos SET lider_id = $1 WHERE id = $2", [usuario(4), proyecto(1)]),
    { code: "23514", constraint: "proyecto_lider_activo" });
  await assert.rejects(pool.query("UPDATE public.usuarios SET desactivado_en = now() WHERE id = $1", [usuario(2)]),
    { code: "23514", constraint: "usuario_dirige_proyecto" });
  await assert.rejects(pool.query("UPDATE public.integrantes SET retirado_en = now() WHERE proyecto_id = $1 AND usuario_id = $2",
    [proyecto(1), usuario(4)]), { code: "23514", constraint: "integrante_retiro_controlado" });
  await assert.rejects(enTransaccion(pool, async (db) => {
    await db.query("UPDATE public.equipo_integrantes SET retirado_en = now() WHERE proyecto_id = $1 AND usuario_id = $2",
      [proyecto(1), usuario(8)]);
    await db.query("UPDATE public.integrantes SET retirado_en = now() WHERE proyecto_id = $1 AND usuario_id = $2",
      [proyecto(1), usuario(8)]);
    await db.query("INSERT INTO public.tareas (proyecto_id, responsable_id, titulo) VALUES ($1, $2, 'Prueba')",
      [proyecto(1), usuario(8)]);
  }), { code: "23514", constraint: "tarea_responsable_activo" });
});

test("comprueba fechas, miembros de equipo y baja de proyectos", async () => {
  await assert.rejects(pool.query(
    "INSERT INTO public.tareas (proyecto_id, titulo, fecha_inicio) SELECT id, 'Prueba', fecha_inicio - 1 FROM public.proyectos WHERE id = $1",
    [proyecto(1)],
  ), { code: "23514", constraint: "tarea_fechas_proyecto" });
  await assert.rejects(pool.query(
    "UPDATE public.proyectos SET fecha_inicio = fecha_inicio + 31 WHERE id = $1",
    [proyecto(1)],
  ), { code: "23514", constraint: "proyecto_fechas_tareas" });
  await assert.rejects(pool.query("UPDATE public.proyectos SET eliminado_en = now() WHERE id = $1", [proyecto(1)]),
    { code: "23514", constraint: "proyecto_baja_archivada" });
  await assert.rejects(pool.query("UPDATE public.equipos SET eliminado_en = now() WHERE proyecto_id = $1 AND id = $2",
    [proyecto(1), equipo]), { code: "23514", constraint: "equipo_baja_controlada" });
});

test("consulta parametrizada con apóstrofo y paginación estable", async () => {
  const texto = "O'Brien";
  const { rows: [parametro] } = await pool.query("SELECT $1::text AS valor", [texto]);
  assert.equal(parametro.valor, texto);
  const consulta = "SELECT id FROM public.v_tareas_activas " +
    "WHERE proyecto_id = $1 AND strpos(lower(titulo), lower($2)) > 0 " +
    "ORDER BY fecha_vencimiento NULLS LAST, id LIMIT $3 OFFSET $4";
  const primera = await pool.query(consulta, [proyecto(1), "PORTAL", 10, 0]);
  const segunda = await pool.query(consulta, [proyecto(1), "portal", 10, 10]);
  assert.equal(primera.rowCount, 10);
  assert.equal(segunda.rowCount, 10);
  assert.equal(new Set([...primera.rows, ...segunda.rows].map((r) => r.id)).size, 20);
});

test("COMMIT visible desde Pool y ROLLBACK preserva la causa y los datos", async () => {
  const comentario = await enTransaccion(pool, async (db) => {
    const { rows: [antes] } = await db.query("SELECT pg_backend_pid() AS pid");
    const { rows: [nuevo] } = await db.query(
      "INSERT INTO public.comentarios (tarea_id, autor_id, texto) VALUES ($1, $2, $3) RETURNING id",
      [tarea(1), usuario(5), "Comentario confirmado"],
    );
    const { rows: [despues] } = await db.query("SELECT pg_backend_pid() AS pid");
    assert.equal(antes.pid, despues.pid);
    return nuevo.id;
  });
  await assert.rejects(enTransaccion(pool, async (db) => {
    await db.query("UPDATE public.comentarios SET texto = $1 WHERE id = $2", ["Texto revertido", comentario]);
    throw revertir;
  }), (error) => error === revertir);
  const { rows: [confirmado] } = await pool.query("SELECT texto FROM public.comentarios WHERE id = $1", [comentario]);
  assert.equal(confirmado.texto, "Comentario confirmado");
});

test("avance, proyecto sin tareas, exclusión de bajas y proyecto archivado", async () => {
  const { rows } = await pool.query(
    "SELECT proyecto_id, total_activas::int, finalizadas::int, porcentaje::float8 FROM public.v_avance_proyectos ORDER BY proyecto_id",
  );
  assert.deepEqual(rows, [
    { proyecto_id: proyecto(1), total_activas: 22, finalizadas: 7, porcentaje: 31.82 },
    { proyecto_id: proyecto(2), total_activas: 12, finalizadas: 4, porcentaje: 33.33 },
    { proyecto_id: proyecto(3), total_activas: 0, finalizadas: 0, porcentaje: 0 },
    { proyecto_id: proyecto(4), total_activas: 6, finalizadas: 2, porcentaje: 33.33 },
  ]);
});

test("reapertura exige limpiar el cierre, conserva historia y recalcula el avance", async () => {
  await assert.rejects(pool.query("UPDATE public.tareas SET estado_codigo = 'en_proceso' WHERE id = $1", [tarea(3)]),
    { code: "23514", constraint: "tarea_finalizacion" });
  await assert.rejects(enTransaccion(pool, async (db) => {
    await db.query("UPDATE public.tareas t SET estado_codigo = 'en_proceso', finalizada_en = NULL, version = version + 1, " +
      "posicion = (SELECT coalesce(max(x.posicion_activa), 0) + 1 FROM public.tareas x WHERE x.proyecto_id = t.proyecto_id " +
      "AND x.estado_codigo = 'en_proceso') WHERE t.id = $1", [tarea(3)]);
    await db.query("INSERT INTO public.historial_tareas (tarea_id, actor_id, accion, estado_anterior, estado_nuevo) " +
      "VALUES ($1, $2, 'estado', 'finalizado', 'en_proceso')", [tarea(3), usuario(2)]);
    const { rows: [avance] } = await db.query(
      "SELECT total_activas::int, finalizadas::int, porcentaje::float8 FROM public.v_avance_proyectos WHERE proyecto_id = $1",
      [proyecto(1)],
    );
    assert.deepEqual(avance, { total_activas: 22, finalizadas: 6, porcentaje: 27.27 });
    const { rows: cambios } = await db.query(
      "SELECT estado_nuevo FROM public.historial_tareas WHERE tarea_id = $1 ORDER BY ocurrido_en, id", [tarea(3)],
    );
    assert.deepEqual(cambios.map((r) => r.estado_nuevo), ["pendiente", "finalizado", "en_proceso"]);
    throw revertir;
  }), (error) => error === revertir);
});

test("estadísticas, distribución y vencimiento local incluidos hoy y mañana", async () => {
  const { rows: [metricas] } = await pool.query(
    "SELECT total_activas::int, pendientes::int, en_proceso::int, finalizadas::int, vencidas::int " +
    "FROM public.v_avance_proyectos WHERE proyecto_id = $1", [proyecto(1)],
  );
  assert.equal(metricas.pendientes + metricas.en_proceso + metricas.finalizadas, metricas.total_activas);
  assert.ok(metricas.vencidas > 0);
  const { rows: distribucion } = await pool.query(
    "SELECT prioridad_codigo, activas::int, vencidas::int FROM public.v_distribucion_prioridades " +
    "WHERE proyecto_id = $1 ORDER BY orden", [proyecto(1)],
  );
  assert.deepEqual(distribucion.map((r) => r.prioridad_codigo), ["baja", "media", "alta", "urgente"]);
  assert.equal(distribucion.reduce((n, r) => n + r.activas, 0), metricas.total_activas);
  assert.equal(distribucion.reduce((n, r) => n + r.vencidas, 0), metricas.vencidas);
  const { rows: [productividad] } = await pool.query(
    "SELECT asignadas::int, finalizadas::int FROM public.v_productividad_integrantes WHERE proyecto_id = $1 AND usuario_id = $2",
    [proyecto(1), usuario(4)],
  );
  assert.ok(productividad.asignadas > 0 && productividad.finalizadas > 0);
  await assert.rejects(enTransaccion(pool, async (db) => {
    const { rows } = await db.query(
      "INSERT INTO public.tareas (proyecto_id,titulo,fecha_vencimiento) " +
      "SELECT $1,'Vencimiento ' || n,(now() at time zone 'America/Tegucigalpa')::date+n " +
      "FROM generate_series(-1,1) n RETURNING id", [proyecto(1)],
    );
    const { rows: muestra } = await db.query(
      "SELECT vencida FROM public.v_tareas_activas WHERE id = ANY($1::uuid[]) ORDER BY fecha_vencimiento",
      [rows.map((r) => r.id)],
    );
    assert.deepEqual(muestra.map((r) => r.vencida), [true, false, false]);
    throw revertir;
  }), (error) => error === revertir);
});

test("asignación y retiro concurrentes conservan una membresía vigente", async () => {
  const { rows: [cuenta] } = await pool.query(
    "INSERT INTO public.usuarios (rol_codigo, nombre, correo, contrasena_hash) " +
    "SELECT 'colaborador','Concurrencia','concurrencia@demo.taskflow.test',contrasena_hash FROM public.usuarios WHERE id = $1 RETURNING id",
    [usuario(4)],
  );
  await pool.query("INSERT INTO public.integrantes (proyecto_id, usuario_id) VALUES ($1, $2)",
    [proyecto(1), cuenta.id]);

  const asignar = await pool.connect();
  const retirar = await pool.connect();
  let retiro;
  try {
    await asignar.query("BEGIN");
    await asignar.query("INSERT INTO public.tareas (proyecto_id,responsable_id,titulo) VALUES ($1,$2,'Asignación concurrente')",
      [proyecto(1), cuenta.id]);
    await retirar.query("SET statement_timeout = '4s'");
    const { rows: [{ pid }] } = await retirar.query("SELECT pg_backend_pid() AS pid");
    const pendiente = retirar.query("UPDATE public.integrantes SET retirado_en=now() WHERE proyecto_id=$1 AND usuario_id=$2",
      [proyecto(1), cuenta.id]);
    retiro = pendiente.catch((error) => error);
    let espera = false;
    for (let intento = 0; intento < 30 && !espera; intento++) {
      const { rows: [estado] } = await pool.query("SELECT cardinality(pg_blocking_pids($1)) > 0 AS espera", [pid]);
      espera = estado.espera;
      if (!espera) await setTimeout(30);
    }
    assert.equal(espera, true);
    await asignar.query("COMMIT");
    const resultado = await retiro;
    assert.equal(resultado.code, "23514");
    assert.equal(resultado.constraint, "integrante_retiro_controlado");
  } finally {
    await asignar.query("ROLLBACK");
    if (retiro) await retiro;
    asignar.release();
    retirar.release(true);
  }
});
