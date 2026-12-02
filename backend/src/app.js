import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { manejarErrores } from "./middlewares/errores.js";
import { crearLimites } from "./middlewares/limites.js";
import { rutasAuth } from "./routes/auth.js";
import { rutasUsuarios } from "./routes/usuarios.js";
import { rutasTrabajo } from "./routes/trabajo.js";
import { rutasEstadisticas } from "./routes/estadisticas.js";
import { rutasAdjuntos } from "./routes/adjuntos.js";
import { crearAlmacenAdjuntos } from "./services/almacen-adjuntos.js";
import { crearAutenticacion } from "./services/auth.js";
import { ErrorHttp, recursoAusente, responder } from "./utils/http.js";

export async function crearApp({ pool, config, registrar = (dato) => console.error(JSON.stringify(dato)) }) {
  const app = express();
  const origenes = new Set(config.origenes);
  const auth = await crearAutenticacion(pool, config.jwt);
  const almacen = await crearAlmacenAdjuntos(config.adjuntos.directorio);
  const limites = crearLimites(config);

  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.set("query parser", "simple");
  app.use((req, res, next) => {
    req.solicitudId = randomUUID();
    res.set({ "X-Request-Id": req.solicitudId, "Cache-Control": "no-store" });
    return next();
  });
  app.use(helmet({ strictTransportSecurity: config.ambiente === "production" ? undefined : false }));
  app.use(cors({
    origin(origen, seguir) {
      if (origen && !origenes.has(origen)) {
        return seguir(new ErrorHttp(403, "ORIGEN_DENEGADO", "El origen de la solicitud no está permitido."));
      }
      return seguir(null, Boolean(origen));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy", "Retry-After", "Location"],
    credentials: false,
    maxAge: 600,
  }));
  app.use(limites.general);
  app.use(express.json({ limit: "16kb", inflate: false }));

  app.get("/api/v1/salud", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
    } catch {
      throw new ErrorHttp(503, "NO_DISPONIBLE", "El servicio no está disponible temporalmente.");
    }
    return responder(res, { estado: "operativo" });
  });
  app.use("/api/v1/auth", rutasAuth(auth, limites));
  app.use("/api/v1", rutasUsuarios(pool, auth));
  app.use("/api/v1", rutasTrabajo(pool, auth));
  app.use("/api/v1", rutasAdjuntos(pool, auth, almacen, config.adjuntos, registrar));
  app.use("/api/v1", rutasEstadisticas(pool, auth));
  app.use((_req, _res, next) => next(recursoAusente()));
  app.use(manejarErrores(registrar));
  return app;
}
