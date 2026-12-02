import { createHash } from "node:crypto";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ErrorHttp } from "../utils/http.js";

function limitar({ limite, clave, identificador, soloFallos = false }) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: limite,
    identifier: identificador,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: soloFallos,
    ...(clave && { keyGenerator: clave }),
    handler: (_req, _res, next) =>
      next(new ErrorHttp(429, "LIMITE_SOLICITUDES", "Hay demasiados intentos. Espera antes de intentarlo nuevamente.")),
  });
}

export function crearLimites(config) {
  return {
    general: limitar({ limite: config.limiteGeneral, identificador: "taskflow" }),
    loginIp: limitar({ limite: config.limiteLoginIp, identificador: "login-ip", soloFallos: true }),
    loginCuenta: limitar({
      limite: config.limiteLoginCuenta,
      identificador: "login-cuenta",
      soloFallos: true,
      clave: (req) => createHash("sha256")
        .update(JSON.stringify([ipKeyGenerator(req.ip), req.entrada.body.correo])).digest("hex"),
    }),
  };
}
