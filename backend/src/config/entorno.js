import { configurarAdjuntos } from "./adjuntos.js";

export function cargarConfiguracion(entorno = process.env) {
  const ambiente = entorno.NODE_ENV || "development";
  const puerto = entorno.PORT || "3000";
  if (!/^\d{1,5}$/.test(puerto) || Number(puerto) < 1 || Number(puerto) > 65535) {
    throw new Error("PORT debe ser un puerto TCP válido.");
  }

  const jwtSecreto = entorno.JWT_SECRET;
  if (!/^[a-f\d]{64}$/i.test(jwtSecreto ?? "")) {
    throw new Error("JWT_SECRET debe contener 32 bytes aleatorios en hexadecimal.");
  }
  const origenes = (entorno.CORS_ORIGINS ?? "http://127.0.0.1:5173,http://localhost:5173")
    .split(",").map((origen) => origen.trim()).filter(Boolean);
  for (const origen of origenes) {
    const url = URL.parse(origen);
    if (!url || !["http:", "https:"].includes(url.protocol) || url.origin !== origen) {
      throw new Error("CORS_ORIGINS solo admite orígenes HTTP o HTTPS exactos.");
    }
  }

  return {
    ambiente,
    host: entorno.HOST || "127.0.0.1",
    puerto: Number(puerto),
    origenes,
    adjuntos: configurarAdjuntos(entorno),
    jwt: {
      secreto: Buffer.from(jwtSecreto, "hex"),
      emisor: entorno.JWT_ISSUER || "taskflow-api",
      audiencia: entorno.JWT_AUDIENCE || "taskflow-web",
    },
    limiteGeneral: 300,
    limiteLoginIp: 20,
    limiteLoginCuenta: 8,
  };
}
