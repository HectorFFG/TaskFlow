export async function paginar(db, consulta, parametros, entrada, orden) {
  const { pagina = 1, limite = 20 } = entrada;
  const n = parametros.length;
  // El SQL y el orden son constantes de los modelos. Los valores llegan en el arreglo.
  const { rows: [resultado] } = await db.query([
    "WITH coincidencias AS (", consulta, "),",
    "pagina AS (SELECT * FROM coincidencias ORDER BY", orden,
    "LIMIT $" + (n + 1), "OFFSET $" + (n + 2), ")",
    "SELECT (SELECT count(*)::int FROM coincidencias) AS total,",
    "COALESCE((SELECT json_agg(p ORDER BY " + orden + ") FROM pagina p), '[]'::json) AS datos",
  ].join(" "), [...parametros, limite, (pagina - 1) * limite]);
  const { total, datos } = resultado;
  return { datos, paginacion: { pagina, limite, total, totalPaginas: Math.ceil(total / limite) } };
}
