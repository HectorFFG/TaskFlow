import { responder } from "../utils/http.js";
import { exportarExcel, exportarPdf } from "../utils/exportar-reportes.js";
import { auditarDescarga, comprobarHuella, conjuntoReporte, dashboard } from "../services/estadisticas.js";

const filtrosDe = ({ params, query }) => ({ ...query, proyectoId: params.proyectoId ?? query.proyectoId });

export function controladorEstadisticas(pool) {
  return {
    dashboard: async (req, res) => responder(res, await dashboard(pool, req.actor, filtrosDe(req.entrada))),
    vistaPrevia: async (req, res) => {
      const { pagina = 1, limite = 20 } = req.entrada.query;
      const { filas, ...datos } = await conjuntoReporte(pool, req.actor, filtrosDe(req.entrada), req.entrada.params.tipo);
      const inicio = (pagina - 1) * limite;
      return res.json({ datos: { ...datos, filas: filas.slice(inicio, inicio + limite) },
        paginacion: { pagina, limite, total: filas.length, totalPaginas: Math.ceil(filas.length / limite) } });
    },
    descarga: async (req, res) => {
      const filtros = filtrosDe(req.entrada);
      const { tipo, formato } = req.entrada.params;
      const reporte = await conjuntoReporte(pool, req.actor, filtros, tipo);
      comprobarHuella(filtros.huella, reporte.huella);
      const pdf = formato === "pdf";
      const archivo = await (pdf ? exportarPdf(reporte) : exportarExcel(reporte));
      await auditarDescarga(pool, req.actor, filtros, tipo, formato, reporte.filas.length);
      return res.type(pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        .attachment("taskflow-" + tipo + "." + formato).send(archivo);
    },
  };
}
